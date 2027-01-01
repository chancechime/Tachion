import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { E2E_BASE, E2E_PORT, EXT_PATH } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

/**
 * Any Notion tracker: setup (token, create a tracker, match fields), saving into a database
 * with other column names, switching databases in the form, and drag-handle reordering.
 */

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

const db = (dataSourceId: string, title: string) => ({
  dataSourceId,
  title,
  map: {},
  fieldOrder: [],
  hidden: [],
  defaultStage: '',
  defaultTier: '',
  defaultBase: '',
});

/** Two databases: the author's tracker (default) and one with other column names. */
async function setTwoDatabases() {
  await worker.evaluate(
    async (databases) => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set({
        settings: { notionToken: 'test-token', mode: 'popup', databases, activeDb: 'ds-mock' },
      });
    },
    [db('ds-mock', 'Job Application Tracker 2025/26'), db('ds-foreign', 'Applications')],
  );
}

async function storedSettings() {
  return worker.evaluate(
    async () =>
      (await chrome.storage.local.get('settings')).settings as {
        activeDb: string;
        appliedCard?: boolean;
        states?: string[];
        anthropicKey: string;
        contactsDb?: string;
        databases: {
          dataSourceId: string;
          title: string;
          map: Record<string, string>;
          fieldOrder: string[];
          hidden: string[];
        }[];
      },
  );
}

async function openFormFor(jobUrl: string) {
  const job = await context.newPage();
  await job.goto(jobUrl);
  const tabId = await worker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return tab?.id;
  }, jobUrl);
  const form = await context.newPage();
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}`);
  return { form, job };
}

test('setup: check the token, create a tracker, fields match, finish', async () => {
  await worker.evaluate(() => chrome.storage.local.clear());
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/setup.html`);

  // The box and the button under it don't touch.
  const box = (await page.getByLabel('Notion token').boundingBox())!;
  const button = (await page.getByRole('button', { name: 'Check token' }).boundingBox())!;
  expect(button.y - (box.y + box.height)).toBeGreaterThanOrEqual(8);

  // 1. Token: a wrong one is refused, the right one is saved.
  await page.getByLabel('Notion token').fill('wrong');
  await page.getByRole('button', { name: 'Check token' }).click();
  await expect(page.getByRole('status')).toContainText('Notion rejected the token');
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByLabel('Notion token').fill('test-token');
  await page.getByRole('button', { name: 'Check token' }).click();
  // A good token moves on to the next step by itself.
  await expect(page.getByRole('heading', { name: 'Choose a tracker' })).toBeVisible();

  // 2. Create a tracker in a shared page.
  await page.getByRole('radio', { name: 'Create a tracker' }).click();
  await expect(page.getByLabel('Parent page')).toHaveValue('page-root');
  await page.getByLabel('Tracker name').fill('My applications');
  await page.getByRole('button', { name: 'Create tracker' }).click();
  await expect.poll(() => mock.databases).toHaveLength(1);
  expect(mock.databases[0]!.title).toBe('My applications');
  expect(Object.keys(mock.databases[0]!.properties)).toContain('Resume');
  // Connecting moves on to the field matches.
  await expect(page.getByRole('heading', { name: 'Match fields' })).toBeVisible();

  // 3. Every field matched to the new columns; no problems, so Next is enabled.
  await expect(page.getByLabel('Column for Company')).toHaveValue('Company');
  await expect(page.getByLabel('Column for Link')).toHaveValue('Link');
  await expect(page.getByLabel('Column for Resume')).toHaveValue('Resume');
  await expect(page.getByLabel('Column for Work type')).toHaveValue('Location');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next' }).click();

  // 4. Defaults: Stage starts at Applied for a created tracker.
  await expect(page.getByLabel('Default stage')).toHaveValue('Applied');
  const card = page.getByRole('checkbox', { name: 'Ask to save after I apply' });
  await expect(card).toBeChecked();
  await card.click();
  await expect(card).not.toBeChecked();
  await page.getByRole('button', { name: 'Next' }).click();

  // 5. Places: a state, then two places to add. Finish warns once if they weren't added.
  await page.getByRole('group', { name: 'States' }).getByLabel('Texas').check();
  // The list stays open for more states.
  await expect(page.getByRole('group', { name: 'States' })).toBeVisible();
  const texas = page.getByRole('group', { name: 'Places in Texas' });
  await texas.getByLabel('Texas (whole state)').check();
  await texas.getByLabel('Austin').check();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('alert')).toContainText('You checked 2 places');
  await page.getByRole('button', { name: 'Add 2 places to Notion' }).click();
  await expect(page.getByRole('status')).toHaveText('Added 2 places to Notion.');
  await expect(texas.getByLabel('Austin')).toBeDisabled();
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Good to know' })).toBeVisible();
  await expect(page.getByText('Keyboard shortcut')).toBeVisible();

  const s = await storedSettings();
  expect(s.activeDb).toBe('ds-new-1');
  expect(s.appliedCard).toBe(false);
  expect(s.states).toEqual(['TX']);
  expect(s.databases.map((d) => d.title)).toEqual(['My applications']);
  expect(s.databases[0]!.map.company).toBe('Company');
  await page.close();
});

test('setup: a personal token needs no sharing, and an expired one says what to do', async () => {
  await worker.evaluate(() => chrome.storage.local.clear());
  mock.shared = false;
  const page = await context.newPage();
  try {
    await page.goto(`chrome-extension://${extensionId}/setup.html`);
    await expect(page.getByRole('link', { name: 'notion.so/developers/tokens' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'notion.so/profile/integrations' })).toBeHidden();
    await page.getByText('Limit Tachion to pages you pick').click();
    await expect(page.getByRole('link', { name: 'notion.so/profile/integrations' })).toBeVisible();
    await page.getByLabel('Notion token').fill('personal-token');
    await page.getByRole('button', { name: 'Check token' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a tracker' })).toBeVisible();
    await expect(page.getByRole('note')).toContainText('didn’t find any databases');
    await expect(page.getByText('Connections')).toHaveCount(0);
    mock.shared = true;
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await page.getByRole('button', { name: 'Use this database' }).click();
    await expect(page.getByRole('heading', { name: 'Match fields' })).toBeVisible();
  } finally {
    mock.shared = true;
  }

  // Notion stops accepting the token.
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({ settings: { ...(settings as object), notionToken: 'old' } });
  });
  const { form, job } = await openFormFor(`${E2E_BASE}/job?id=expired`);
  const warning = form.locator('.note.warn', { hasText: 'Notion rejected the token' });
  await expect(warning.getByRole('link', { name: 'Make a new token' })).toHaveAttribute(
    'href',
    'https://www.notion.so/developers/tokens',
  );
  await expect(warning.getByRole('button', { name: 'Open options' })).toBeVisible();
  await form.close();
  await job.close();
  await page.close();
});

test('setup: nothing shared shows how to share; the Claude key is checked before saving', async () => {
  await worker.evaluate(() => chrome.storage.local.clear());
  mock.shared = false;
  try {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/setup.html`);
    await page.getByLabel('Notion token').fill('test-token');
    await page.getByRole('button', { name: 'Check token' }).click();
    await expect(page.getByRole('heading', { name: 'Choose a tracker' })).toBeVisible();

    const guide = page.getByRole('note');
    await expect(guide).toContainText('hasn’t shared any databases');
    await guide.getByRole('button', { name: 'No tracker yet? Create one' }).click();
    await expect(page.getByRole('note')).toContainText('inside a page you share');

    // The user shares in Notion and comes back.
    mock.shared = true;
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await expect(page.getByLabel('Parent page')).toHaveValue('page-root');
    await page.getByRole('radio', { name: 'Use a database' }).click();
    await expect(page.getByLabel('Database', { exact: true })).toHaveValue('ds-mock');
    await page.getByRole('button', { name: 'Use this database' }).click();
    await expect(page.getByRole('heading', { name: 'Match fields' })).toBeVisible();
    await expect(page.getByLabel('Column for Company')).toHaveValue('Company ');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('radio', { name: 'Create a tracker' }).click();
    await expect(page.getByLabel('Parent page')).toHaveValue('page-root');
    await expect(page.getByRole('note')).toHaveCount(0);
    await page.getByRole('button', { name: 'Create tracker' }).click();
    await expect(page.getByRole('heading', { name: 'Match fields' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();

    // Contacts can be created on the last step too.
    await page.getByRole('button', { name: 'Create a contacts database' }).click();
    await page.getByRole('button', { name: 'Create it' }).click();
    await expect(page.getByText('Created “Contacts”')).toBeVisible();
    expect((await storedSettings()).contactsDb).toMatch(/^ds-new-/);

    // Optional Claude key on the last step: saved only once Anthropic accepts it.
    await page.getByLabel('Anthropic API key').fill('wrong-key');
    await page.getByRole('button', { name: 'Check key' }).click();
    await expect(page.getByText('Anthropic rejected the API key')).toBeVisible();
    expect((await storedSettings()).anthropicKey).toBe('');
    await page.getByLabel('Anthropic API key').fill('test-key');
    await page.getByRole('button', { name: 'Check key' }).click();
    await expect(page.getByText('Key works')).toBeVisible();
    expect((await storedSettings()).anthropicKey).toBe('test-key');
    await page.close();
  } finally {
    mock.shared = true;
  }
});

test('switching to another database keeps the entry and saves with its column names', async () => {
  await setTwoDatabases();
  const { form } = await openFormFor(`${E2E_BASE}/job?id=switch`);
  const switcher = form.getByRole('combobox', { name: 'Database' });
  await expect(switcher).toHaveValue('ds-mock');
  await expect(form.getByLabel('Tier', { exact: true })).toBeVisible();
  await expect(form.locator('.chip', { hasText: 'IT Specialist' })).toBeVisible();

  await switcher.selectOption('ds-foreign');
  // That database has no Tier or Base column; Stage takes its own options.
  await expect(form.getByLabel('Tier', { exact: true })).toHaveCount(0);
  await expect(form.getByLabel('Resume', { exact: true })).toHaveCount(0);
  await expect(form.getByLabel('Stage')).toHaveValue('Applied');
  await expect(form.locator('.chip', { hasText: 'IT Specialist' })).toBeVisible();
  await expect(form.getByLabel('Company')).toHaveValue('Wingtip');

  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  const saved = mock.created.at(-1)!;
  expect(saved.parent).toEqual({ type: 'data_source_id', data_source_id: 'ds-foreign' });
  expect(saved.properties).toMatchObject({
    Employer: { title: [{ type: 'text', text: { content: 'Wingtip' } }] },
    'Job Title': { rich_text: [{ type: 'text', text: { content: 'IT Specialist' } }] },
    URL: { url: `${E2E_BASE}/job?id=switch` },
    Status: { status: { name: 'Applied' } },
    City: { rich_text: [{ type: 'text', text: { content: 'Austin' } }] },
  });
  expect(saved.properties).not.toHaveProperty('Tier');

  // The choice sticks: the next entry goes to the same database.
  expect((await storedSettings()).activeDb).toBe('ds-foreign');
  const next = await openFormFor(`${E2E_BASE}/job?id=switch`);
  await expect(next.form.getByRole('combobox', { name: 'Database' })).toHaveValue('ds-foreign');
  // Already logged there.
  await expect(next.form.getByRole('alert')).toContainText('Already logged');
  await next.form.close();
});

test('drag handles reorder form fields and databases (keyboard)', async () => {
  await setTwoDatabases();
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  // Notes to the top of the form: focus its handle, Space, Home, Space.
  const notes = options.getByRole('button', { name: 'Move Notes' });
  await notes.focus();
  await notes.press(' ');
  await notes.press('Home');
  await notes.press(' ');
  await expect(options.getByRole('status').last()).toContainText('Notes dropped at position 1');
  await expect.poll(async () => (await storedSettings()).databases[0]!.fieldOrder[0]).toBe('notes');

  // Applications above the author's tracker.
  const apps = options.getByRole('button', { name: 'Move Applications' });
  await apps.focus();
  await apps.press(' ');
  await apps.press('ArrowUp');
  await apps.press(' ');
  await expect
    .poll(async () => (await storedSettings()).databases.map((d) => d.dataSourceId))
    .toEqual(['ds-foreign', 'ds-mock']);
  await options.close();

  const { form } = await openFormFor(`${E2E_BASE}/job?id=order`);
  await expect(form.locator('.fields > .field').first()).toContainText('Notes');
  await expect(form.getByRole('combobox', { name: 'Database' }).locator('option')).toHaveText([
    'Applications',
    'Job Application Tracker 2025/26',
  ]);
  await form.close();
});

test('a mouse drag on a handle moves the row', async () => {
  await setTwoDatabases();
  const options = await context.newPage();
  // Tall enough that both rows are on screen (raw mouse moves don't scroll).
  await options.setViewportSize({ width: 800, height: 1600 });
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(options.getByLabel('Column for Company')).toBeVisible();
  const from = (await options.getByRole('button', { name: 'Move Notes' }).boundingBox())!;
  const to = (await options.getByRole('button', { name: 'Move Work type' }).boundingBox())!;
  const x = from.x + from.width / 2;
  await options.mouse.move(x, from.y + from.height / 2);
  await options.mouse.down();
  for (let i = 1; i <= 5; i++) await options.mouse.move(x, from.y + (to.y + 2 - from.y) * (i / 5));
  await options.mouse.up();
  await expect
    .poll(async () => (await storedSettings()).databases[0]!.fieldOrder.slice(0, 3))
    .toEqual(['role', 'notes', 'workType']);
  await options.close();
});

test('unticking a field hides it, its buddy takes the row, and it is not saved', async () => {
  await setTwoDatabases();
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  const showBase = options.getByLabel('Show Resume in the form');
  await expect(showBase).toBeChecked();
  await expect(options.getByLabel('Show Company in the form')).toBeDisabled();
  await showBase.uncheck();
  await expect.poll(async () => (await storedSettings()).databases[0]!.hidden).toEqual(['base']);
  // Still matched to its column for when it's ticked back on.
  await expect(options.getByLabel('Column for Resume')).toHaveValue('Base');
  await options.close();

  const { form } = await openFormFor(`${E2E_BASE}/job?id=hidden`);
  await expect(form.getByLabel('Salary')).toBeVisible();
  await expect(form.getByLabel('Resume', { exact: true })).toHaveCount(0);
  await expect(form.locator('.field', { hasText: 'Salary' })).toHaveClass(/\bwide\b/);
  await expect(form.locator('.field', { hasText: 'Stage' })).not.toHaveClass(/\bwide\b/);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(mock.created.at(-1)!.properties).not.toHaveProperty('Base');
  expect(mock.created.at(-1)!.properties).toHaveProperty('Salary');
  await form.close();
});

test('a select dropdown can add a new option; a status one cannot', async () => {
  await setTwoDatabases();
  const { form } = await openFormFor(`${E2E_BASE}/job?id=newsource`);
  const source = form.getByLabel('Source', { exact: true });
  await expect(source.locator('option', { hasText: 'Add new…' })).toHaveCount(1);
  // Interview Stage is a status column: Notion's API can't add options to it.
  await expect(
    form.getByLabel('Stage', { exact: true }).locator('option', { hasText: 'Add new…' }),
  ).toHaveCount(0);
  await source.selectOption({ label: 'Add new…' });
  const input = form.getByLabel('New Source');
  await input.fill('Referral');
  await input.press('Enter');
  await expect(form.getByLabel('Source', { exact: true })).toHaveValue('Referral');
  await expect(form.getByLabel('Source', { exact: true }).locator('option:checked')).toHaveText(
    'Referral (new)',
  );
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(mock.created.at(-1)!.properties['Source']).toEqual({ select: { name: 'Referral' } });
  await form.close();
});

// Types for the service-worker callbacks above (they run in the extension, not in Node).
test('options: reset asks twice, erases the settings, keeps the count and Notion, opens setup', async () => {
  const stored = () =>
    worker.evaluate(async () => ({
      local: await chrome.storage.local.get(null),
      session: await chrome.storage.session.get(null),
    }));
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings');
    await chrome.storage.local.set({
      settings: { ...(settings as object), notionToken: 'test-token', anthropicKey: 'sk-test' },
      tally: { date: '2026-01-01', count: 2, total: 9 },
      resetProbe: 1,
    });
    await chrome.storage.session.set({ resetProbe: 1 });
  });
  const before = await stored();
  const made = [mock.created.length, mock.databases.length];
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const open = page.getByRole('button', { name: 'Reset Tachion…' });

  // Backing out of either question changes nothing.
  await open.click();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await open.click();
  // A double click on Continue doesn't get through the second question.
  await page.getByRole('button', { name: 'Continue' }).dblclick();
  await expect(page).toHaveURL(/options\.html$/);
  expect((await stored()).local.settings).toEqual(before.local.settings);

  await page.reload();
  await open.click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Keep my settings' })).toBeFocused();
  await page.getByRole('button', { name: 'Erase and start over' }).click();
  await expect(page).toHaveURL(/setup\.html$/);
  await expect(page.getByRole('heading', { name: 'Connect Notion' })).toBeVisible();
  await expect(page.getByLabel('Notion token')).toHaveValue('');
  const after = await stored();
  expect(JSON.stringify(after)).not.toMatch(/test-token|sk-test|resetProbe|ds-/);
  expect(after.local.tally).toEqual(before.local.tally);
  expect([mock.created.length, mock.databases.length]).toEqual(made);
  await page.close();
});

declare const chrome: {
  storage: {
    local: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: string | null) => Promise<Record<string, unknown>>;
      clear: () => Promise<void>;
    };
    session: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: string | null) => Promise<Record<string, unknown>>;
    };
  };
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
};
