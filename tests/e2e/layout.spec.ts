import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { E2E_BASE, E2E_PORT, EXT_PATH } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

/** Tile layout: field sizes in the form, and editing the layout on the form itself. */

let context: BrowserContext;
let worker: Worker;
let extensionId: string;
let mock: MockNotion;
let profileDir: string;

test.beforeAll(async () => {
  mock = await startMockNotion(E2E_PORT);
  profileDir = mkdtempSync(join(tmpdir(), 'tachion-e2e-'));
  context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
});

test.afterAll(async () => {
  await context?.close();
  await mock?.close();
  if (profileDir) rmSync(profileDir, { recursive: true, force: true });
});

interface StoredDb {
  dataSourceId: string;
  map: Record<string, string>;
  fieldOrder: string[];
  hidden: string[];
  sizes: Record<string, string>;
}

/** The author's tracker as stored before tiles existed (no `sizes`), plus `extra`. */
const db = (extra: object = {}, dataSourceId = 'ds-mock', title = 'Job Application Tracker') => ({
  dataSourceId,
  title,
  map: {},
  fieldOrder: [],
  hidden: [],
  defaultStage: '',
  defaultTier: '',
  defaultBase: '',
  ...extra,
});

async function setDatabases(databases: object[], extra: object = {}) {
  await worker.evaluate(
    async (settings) => {
      await chrome.storage.local.clear();
      await chrome.storage.session.clear();
      await chrome.storage.local.set({ settings });
    },
    { notionToken: 'test-token', mode: 'popup', databases, activeDb: 'ds-mock', ...extra },
  );
}

async function storedDb(id = 'ds-mock'): Promise<StoredDb> {
  const databases = await worker.evaluate(
    async () =>
      ((await chrome.storage.local.get('settings')).settings as { databases: unknown[] }).databases,
  );
  return (databases as StoredDb[]).find((d) => d.dataSourceId === id)!;
}

/** Changes the first database's sizes without touching drafts. */
async function setSizes(sizes: Record<string, string>) {
  await worker.evaluate(async (next) => {
    const settings = (await chrome.storage.local.get('settings')).settings as {
      databases: { sizes?: unknown }[];
    };
    settings.databases[0]!.sizes = next;
    await chrome.storage.local.set({ settings });
  }, sizes);
}

/** Notes in the unsaved draft of `/job?id=<id>`. */
const draftNotes = (id: string) =>
  worker.evaluate(async (link) => {
    const { drafts } = await chrome.storage.session.get('drafts');
    return (drafts as Record<string, { values: { notes: string } }> | undefined)?.[link]?.values
      .notes;
  }, `${E2E_BASE}/job?id=${id}`);

async function openForm(path: string) {
  const jobUrl = `${E2E_BASE}${path}`;
  const job = await context.newPage();
  await job.goto(jobUrl);
  const tabId = await worker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return tab?.id;
  }, jobUrl);
  const form = await context.newPage();
  // Popup width: the grid is 372px wide.
  await form.setViewportSize({ width: 400, height: 600 });
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}`);
  await expect(form.getByLabel('Company', { exact: true })).toBeVisible();
  return form;
}

/** The field's box in the form, by its label. */
const field = (form: Page, label: string) =>
  form.locator('.fields > .field').filter({
    has: form.locator('.label-text', { hasText: new RegExp(`^${label}$`) }),
  });

test('sizes from settings shape the form', async () => {
  await setDatabases([db({ sizes: { salary: 'tall', stage: 'tall', role: 'tall' } })]);
  const form = await openForm('/job?id=sizes');
  await expect(field(form, 'Salary')).toHaveClass(/\bwide\b/);
  await expect(field(form, 'Salary')).toHaveClass(/\btall\b/);
  const stage = form.getByRole('radiogroup', { name: 'Stage' });
  await expect(stage.getByRole('radio')).toHaveText([
    'Not Applied',
    'Applied',
    'Offer',
    'Rejected',
  ]);
  await expect(form.getByRole('combobox', { name: 'Stage' })).toHaveCount(0);

  // Salary shows the Pay line from Notes.
  await form.getByLabel('Notes').fill('Pay: $70k–$90k\nBenefits: medical\nGood team');
  await expect(form.getByLabel('Posting’s lowest pay')).toHaveValue('$70,000');
  await expect(form.getByLabel('Posting’s highest pay')).toHaveValue('$90,000');
  await expect(field(form, 'Salary')).toContainText('medical');

  // Role offers the closest saved roles; picking one replaces the role and moves Base along.
  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  await roles.fill('Senior Data Analyst');
  await roles.press('Enter');
  await field(form, 'Position/Role').getByRole('button', { name: 'Junior Data Analyst' }).click();
  await expect(field(form, 'Position/Role').locator('.chip')).toHaveText(/Junior Data Analyst/);
  await expect(form.getByLabel('Resume')).toHaveValue('DATA');
  await form.close();
});

test('a one-line Notes tile keeps the other lines; dates have quick picks', async () => {
  await setDatabases([db({ sizes: { followUp: 'tall', dateApplied: 'full' } })]);
  const first = await openForm('/job?id=notes-line');
  await first.getByLabel('Notes').fill('One\nTwo\nThree');
  await expect.poll(() => draftNotes('notes-line')).toBe('One\nTwo\nThree');
  await first.close();
  await setSizes({ notes: 'full', followUp: 'tall', dateApplied: 'full' });

  const form = await openForm('/job?id=notes-line');
  const notes = form.getByLabel('Notes');
  await expect(notes).toHaveJSProperty('tagName', 'INPUT');
  await expect(notes).toHaveValue('One');
  await notes.fill('Uno');
  const followUp = form.getByLabel('Follow-up');
  const before = await followUp.inputValue();
  await field(form, 'Follow-up').getByRole('button', { name: 'In 14 days' }).click();
  await expect(followUp).not.toHaveValue(before);
  await expect(field(form, 'Date applied')).toContainText(/day$/);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(mock.created.at(-1)!.properties['Notes/ Comments/ Benefits']).toEqual({
    rich_text: [{ type: 'text', text: { content: 'Uno\nTwo\nThree' } }],
  });
  await form.close();
});

test('an old install looks the same', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=old-install');
  const labels = (sel: string) => form.locator(`.fields > ${sel} .label-text`).allTextContents();
  expect(await labels('.field')).toEqual([
    'Position/Role',
    'Work type',
    'City',
    'Source',
    'Stage',
    'Resume',
    'Salary',
    'Tier',
    'Date applied',
    'Follow-up',
    'Website',
    'Contact',
    'Notes',
  ]);
  expect(await labels('.field.wide')).toEqual([
    'Position/Role',
    'Work type',
    'City',
    'Tier',
    'Notes',
  ]);
  await expect(form.getByRole('radiogroup', { name: 'Tier' })).toBeVisible();
  await expect(form.getByRole('combobox', { name: 'Stage' })).toBeVisible();
  await expect(form.getByLabel('Notes')).toHaveJSProperty('tagName', 'TEXTAREA');
  // Opening the form stores no layout.
  expect((await storedDb()).sizes ?? {}).toEqual({});
  await form.close();
});

test('the role list isn’t cut off by its tile', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=role-list');
  await form.getByRole('combobox', { name: 'Position/Role' }).click();
  const last = form.getByRole('listbox', { name: 'Position/Role' }).getByRole('option').last();
  await expect(last).toHaveText('Product Manager');
  await last.click();
  await expect(field(form, 'Position/Role').locator('.chip')).toHaveText(/Product Manager/);
  await form.close();
});

const tile = (form: Page, name: string | RegExp) =>
  form.getByRole('application', { name: 'Form fields' }).getByRole('button', { name });

async function editLayout(form: Page) {
  await form.getByRole('button', { name: 'Edit layout' }).click();
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
}

test('resize, hide and add back are kept', async () => {
  await setDatabases([db()]);
  let form = await openForm('/job?id=edit');
  await editLayout(form);
  await expect(form.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Cancel' })).toHaveCount(0);

  await tile(form, 'Salary, Half').click();
  await expect(form.getByRole('heading', { name: 'How should Salary look?' })).toBeVisible();
  await form.getByRole('button', { name: 'Tall', exact: true }).click();
  await expect(tile(form, 'Salary, Tall')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Tall', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Base lost its neighbor: its true size and a space show while editing.
  await expect(form.getByText('Room for a small tile')).toHaveCount(1);
  await tile(form, 'Tier, Full row').click();
  await form.getByRole('button', { name: 'Hide Tier' }).click();
  await expect(tile(form, /^Tier/)).toHaveCount(0);

  // Closing without Done (the popup closes on blur) loses nothing.
  await expect.poll(async () => (await storedDb()).hidden).toEqual(['tier']);
  await form.close();
  form = await openForm('/job?id=edit');
  await expect(field(form, 'Salary')).toHaveClass(/\btall\b/);
  await expect(field(form, 'Tier')).toHaveCount(0);
  await expect(field(form, 'Resume')).toHaveClass(/\bhalf wide\b/);

  await editLayout(form);
  await form.getByRole('button', { name: 'Add Tier' }).click();
  await expect(tile(form, 'Tier, Full row')).toBeFocused();
  await form.getByRole('button', { name: 'Done' }).click();
  await expect(field(form, 'Tier')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Edit layout' })).toBeFocused();
  await form.close();
});

test('re-mapping changes where the value saves', async () => {
  const map = {
    company: 'Company ',
    link: 'Link',
    role: 'Position/Role',
    source: 'Source',
    tier: 'Tier',
    notes: 'Notes/ Comments/ Benefits',
  };
  await setDatabases([db({ map })]);
  const form = await openForm('/job?id=remap');
  await editLayout(form);
  await tile(form, 'Source, Half').click();
  const column = form.getByLabel('Writes to Notion column');
  // Tier's column is taken; Base's is free.
  await expect(column.locator('option')).toHaveText(['Source', 'Base']);
  await column.selectOption('Base');
  await form.getByRole('button', { name: 'Done' }).click();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  const { properties } = mock.created.at(-1)!;
  expect(properties['Base']).toEqual({ select: { name: 'Direct' } });
  expect(properties).not.toHaveProperty('Source');
  expect((await storedDb()).map).toEqual({ ...map, source: 'Base' });
  await form.close();
});

test('typed values survive; Esc and ⌘↵ in edit mode leave the entry alone', async () => {
  await setDatabases([db()]);
  const saved = mock.created.length;
  const form = await openForm('/job?id=survive');
  await form.getByLabel('Contact').fill('Sam, recruiter');
  await editLayout(form);
  await expect(tile(form, 'Contact, Half')).toContainText('Sam, recruiter');
  await tile(form, 'Contact, Half').press('ControlOrMeta+Enter');
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
  await form.keyboard.press('Escape');
  await expect(form.getByRole('button', { name: 'Edit layout' })).toBeVisible();
  await expect(form.getByLabel('Contact')).toHaveValue('Sam, recruiter');
  expect(mock.created).toHaveLength(saved);
  await form.close();
});

test('keyboard: 1–3 resize, arrows move, changes are announced', async () => {
  await setDatabases([db({ hidden: ['base'] })]);
  const form = await openForm('/job?id=keys');
  await form.getByRole('button', { name: 'Edit layout' }).focus();
  await form.keyboard.press('Enter');
  await expect(tile(form, 'Position/Role, Full row')).toBeFocused();
  const live = form.locator('.layout-editor [aria-live=polite]');

  await tile(form, 'Salary, Half').focus();
  await form.keyboard.press('3');
  await expect(live).toHaveText('Salary, Tall');
  await form.keyboard.press('ArrowDown');
  await expect(live).toHaveText('Salary moved to position 7 of 12');
  await expect(tile(form, 'Salary, Tall')).toBeFocused();
  await expect
    .poll(async () => (await storedDb()).fieldOrder.slice(5, 9))
    .toEqual(['base', 'tier', 'salary', 'dateApplied']);
  expect((await storedDb()).sizes).toEqual({ salary: 'tall' });

  // Website has no Tall.
  await tile(form, 'Website, Half').focus();
  await form.keyboard.press('3');
  await expect(live).toHaveText('Website has no Tall size');
  await expect(tile(form, 'Website, Half')).toBeVisible();
  await form.close();
});

/** Presses at a point, moves in steps, and leaves the button down. */
async function drag(form: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await form.mouse.move(from.x, from.y);
  await form.mouse.down();
  for (let i = 1; i <= 6; i++)
    await form.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
}

test('dragging a tile onto another stores the new order', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=drag-move');
  await editLayout(form);
  const from = (await tile(form, 'City, Full row').boundingBox())!;
  const to = (await tile(form, 'Position/Role, Full row').boundingBox())!;
  const start = { x: from.x + 60, y: from.y + 30 };
  const end = { x: to.x + 60, y: to.y + 15 };
  await drag(form, start, end);
  // It moves live, and is stored only on release.
  await expect(tile(form, /,/).first()).toHaveAccessibleName('City, Full row');
  expect((await storedDb()).fieldOrder.slice(0, 1)).not.toEqual(['city']);
  await form.mouse.up();
  await expect
    .poll(async () => (await storedDb()).fieldOrder.slice(0, 3))
    .toEqual(['city', 'role', 'workType']);
  await expect(tile(form, 'City, Full row')).toBeFocused();

  // Esc during a drag puts the tile back and stays in edit mode.
  const city = (await tile(form, 'City, Full row').boundingBox())!;
  const work = (await tile(form, 'Work type, Full row').boundingBox())!;
  await drag(form, { x: city.x + 60, y: city.y + 30 }, { x: work.x + 60, y: work.y + 50 });
  await expect(tile(form, /,/).first()).toHaveAccessibleName('Position/Role, Full row');
  await form.keyboard.press('Escape');
  await form.mouse.up();
  await expect(tile(form, /,/).first()).toHaveAccessibleName('City, Full row');
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
  expect((await storedDb()).fieldOrder.slice(0, 3)).toEqual(['city', 'role', 'workType']);
  await form.close();
});

test('pulling a corner down near the top edge doesn’t scroll the other way', async () => {
  await setDatabases([db({ fieldOrder: ['salary', 'stage'] })]);
  const form = await openForm('/job?id=drag-edge');
  await editLayout(form);
  // The corner's middle ends up 20px below the top of the scrolling part.
  const at = await tile(form, 'Salary, Half').evaluate((el) => {
    const scroller = el.closest('form')!;
    const corner = () => el.querySelector('.tile-corner')!.getBoundingClientRect();
    scroller.scrollTop += corner().top + 12 - scroller.getBoundingClientRect().top - 20;
    return { x: corner().left + 12, y: corner().top + 12, scrolled: scroller.scrollTop };
  });
  expect(at.scrolled).toBeGreaterThan(20);
  await form.mouse.move(at.x, at.y);
  await form.mouse.down();
  await form.mouse.move(at.x, at.y + 6);
  // Long enough for the page to have scrolled all the way up.
  await form.waitForTimeout(150);
  expect(await form.locator('form').evaluate((el) => el.scrollTop)).toBe(at.scrolled);
  await form.mouse.up();
  await form.close();
});

test('dragging a corner resizes: down to Tall, out to Full row, back to Half', async () => {
  await setDatabases([db({ fieldOrder: ['salary', 'stage'] })]);
  const form = await openForm('/job?id=drag-size');
  await editLayout(form);
  const pull = async (name: string, dx: number, dy: number) => {
    const handle = tile(form, name).locator('.tile-corner');
    // Waits until the tile has stopped sliding.
    await handle.hover();
    const corner = (await handle.boundingBox())!;
    const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
    await drag(form, from, { x: from.x + dx, y: from.y + dy });
    await form.mouse.up();
  };
  const size = async () => (await storedDb()).sizes?.salary;
  await pull('Salary, Half', 0, 60);
  await expect.poll(size).toBe('tall');
  await pull('Salary, Tall', 0, -60);
  await expect.poll(size).toBe('full');
  await pull('Salary, Full row', -190, 0);
  await expect.poll(size).toBe('half');
  // A tile in the right column has no room to its right: a short pull is enough.
  await pull('Stage, Half', 26, 0);
  await expect.poll(async () => (await storedDb()).sizes.stage).toBe('full');
  await form.close();
});

test('split mode: the panel stays in view while the page scrolls', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=split-panel');
  await form.goto(`${form.url()}&mode=split`);
  await editLayout(form);
  const reset = form.getByRole('button', { name: 'Reset layout' });
  await expect(reset).toBeInViewport({ ratio: 1 });
  // Focusing the last tile scrolls it clear of the panel.
  await tile(form, 'Notes, Tall').focus();
  await expect(reset).toBeInViewport({ ratio: 1 });
  const notes = (await tile(form, 'Notes, Tall').boundingBox())!;
  const panel = (await form.getByRole('region', { name: 'Layout' }).boundingBox())!;
  expect(notes.y + notes.height).toBeLessThanOrEqual(panel.y);
  await form.close();
});

test('tiles slide to their places, but not under reduced motion', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=motion');
  await editLayout(form);
  /** Moves the first tile down and counts the animations that start. */
  const animations = (key: string) =>
    form.evaluate(async (k) => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true }),
      );
      await new Promise((r) => requestAnimationFrame(r));
      return document.querySelector('.tile-grid')!.getAnimations({ subtree: true }).length;
    }, key);
  expect(await animations('ArrowDown')).toBeGreaterThan(0);
  await form.emulateMedia({ reducedMotion: 'reduce' });
  await form.waitForFunction(() => document.getAnimations().length === 0);
  expect(await animations('ArrowDown')).toBe(0);
  await expect(tile(form, /,/).nth(2)).toHaveAccessibleName('Position/Role, Full row');
  await form.close();
});

test('Reset returns to the default layout and keeps the column matches', async () => {
  const map = { company: 'Company ', link: 'Link', salary: 'Salary', source: 'Base', tier: 'Tier' };
  await setDatabases([
    db({ map, sizes: { salary: 'tall' }, hidden: ['tier'], fieldOrder: ['tier', 'salary'] }),
  ]);
  const form = await openForm('/job?id=reset');
  await editLayout(form);
  await form.getByRole('button', { name: 'Reset layout' }).click();
  await expect(tile(form, /,/)).toHaveCount(3);
  await expect(tile(form, 'Salary, Full row')).toBeVisible();
  await expect.poll(async () => (await storedDb()).hidden).toEqual([]);
  const stored = await storedDb();
  expect(stored.sizes).toEqual({ salary: 'full', stage: 'full', followUp: 'tall' });
  expect(stored.fieldOrder.slice(0, 3)).toEqual(['role', 'workType', 'city']);
  expect(stored.map).toEqual(map);
  await form.close();
});

test('switching trackers while editing loads that tracker’s layout', async () => {
  await setDatabases([
    db({ sizes: { salary: 'full' } }),
    db({ sizes: { notes: 'half' }, hidden: ['city'] }, 'ds-foreign', 'Applications'),
  ]);
  const form = await openForm('/job?id=edit-switch');
  await editLayout(form);
  await tile(form, 'Salary, Full row').press('3');
  await expect(tile(form, 'Salary, Tall')).toBeVisible();

  const switcher = form.getByRole('combobox', { name: 'Database' });
  await switcher.selectOption('ds-foreign');
  await expect(tile(form, 'Notes, Half')).toBeVisible();
  await expect(tile(form, 'Salary, Half')).toBeVisible();
  await expect(tile(form, /^(City|Tier)/)).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Add City' })).toBeVisible();
  await tile(form, 'Notes, Half').press('2');
  await expect.poll(async () => (await storedDb('ds-foreign')).sizes).toEqual({ notes: 'full' });
  expect((await storedDb()).sizes).toEqual({ salary: 'tall' });

  // Back again: the change made earlier is still there.
  await switcher.selectOption('ds-mock');
  await expect(tile(form, 'Salary, Tall')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
  await form.close();
});

test('a Claude answer during edit mode fills values and stays in edit mode', async () => {
  await setDatabases([db()], { anthropicKey: 'test-key', claudeAuto: true });
  mock.claude = {
    status: 200,
    delayMs: 1500,
    output: {
      company: 'Contoso',
      role: 'Product Manager',
      city: 'Seattle',
      work_type: 'Remote',
      salary_yearly: 120000,
      base: 'PRODUCT',
      notes: 'Pay: $120,000 - $140,000 per year',
    },
  };
  const form = await openForm('/job-plain?id=edit-claude');
  await editLayout(form);
  await expect(tile(form, 'City, Full row')).not.toContainText('Seattle');
  await tile(form, 'City, Full row').press('ArrowUp');
  await expect(tile(form, 'City, Full row')).toContainText('Seattle');
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(tile(form, 'City, Full row')).toBeFocused();
  await form.getByRole('button', { name: 'Done' }).click();
  await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Contoso');
  await expect(field(form, 'City').getByLabel('Filled by Claude')).toBeVisible();
  await expect(form.getByRole('status')).toContainText('Claude filled');
  await form.close();
});

// Types for the service-worker callbacks above (they run in the extension, not in Node).
test('option checkboxes and radios keep their size beside long text', async () => {
  await setDatabases([db()]);
  const page = await context.newPage();
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(page.getByText('Show the Tachion circle on job postings')).toBeVisible();
  const widths = await page
    .locator('.radio input')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(widths.length).toBeGreaterThan(2);
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(12);
  await page.close();
});

test('text is 13px, not the 75% Chrome gives extension pages', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=text-size');
  for (const name of ['Save', 'Cancel'])
    await expect(form.getByRole('button', { name, exact: true })).toHaveCSS('font-size', '13px');
  await form.close();
});

declare const chrome: {
  storage: {
    local: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: string) => Promise<Record<string, unknown>>;
      clear: () => Promise<void>;
    };
    session: {
      get: (key: string) => Promise<Record<string, unknown>>;
      clear: () => Promise<void>;
    };
  };
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
};
