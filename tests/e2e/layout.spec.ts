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
import { join, resolve } from 'node:path';
import { E2E_BASE, E2E_PORT } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

/** Tile layout: field sizes in the form, and editing the layout on the form itself. */
const EXT_PATH = resolve(import.meta.dirname, '../../.output/e2e/chrome-mv3');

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
  await expect(stage.getByRole('radio')).toHaveText(['Not Applied', 'Applied', 'Offer']);
  await expect(form.getByRole('combobox', { name: 'Stage' })).toHaveCount(0);

  // Salary shows the Pay line from Notes, read only.
  await form.getByLabel('Notes').fill('Pay: $70k–$90k\nBenefits: medical\nGood team');
  await expect(field(form, 'Salary')).toContainText('$70k–$90k');
  await expect(field(form, 'Salary')).toContainText('medical');

  // Role offers the closest saved roles; picking one replaces the role and moves Base along.
  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  await roles.fill('Senior Data Analyst');
  await roles.press('Enter');
  await field(form, 'Position/Role').getByRole('button', { name: 'Junior Data Analyst' }).click();
  await expect(field(form, 'Position/Role').locator('.chip')).toHaveText(/Junior Data Analyst/);
  await expect(form.getByLabel('Base')).toHaveValue('DATA');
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
    'Base',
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

// Types for the service-worker callbacks above (they run in the extension, not in Node).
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
