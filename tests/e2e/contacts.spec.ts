import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { E2E_BASE, E2E_PORT, EXT_PATH } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

/** Outreach: choosing a contacts database, and adding people linked to a logged job. */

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

async function setSettings(extra: Record<string, unknown> = {}) {
  await worker.evaluate(
    async (settings) => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set({ settings });
    },
    { notionToken: 'test-token', dataSourceId: 'ds-mock', mode: 'popup', ...extra },
  );
}

async function openFormFor(jobUrl: string, query = '') {
  const job = await context.newPage();
  await job.goto(jobUrl);
  const tabId = await worker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return tab?.id;
  }, jobUrl);
  const form = await context.newPage();
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}${query}`);
  return form;
}

/** Local calendar date, `days` from now, as YYYY-MM-DD. */
function day(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
}

test('without a contacts database the form offers no contacts', async () => {
  await setSettings();
  const form = await openFormFor(`${E2E_BASE}/job?id=plain-save`);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Add a contact' })).toHaveCount(0);
  // The tracker's relation, rollup and formula columns are left alone.
  const props = Object.keys(mock.created.at(-1)!.properties);
  expect(props).toContain('Company ');
  for (const col of ['Outreach', 'Outreach status', 'Find people'])
    expect(props).not.toContain(col);
});

test('options: choosing the contacts database says how it is linked', async () => {
  await setSettings();
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  const select = page.getByLabel('Contacts database');
  // A tracker is not offered as a place for contacts.
  await expect(select.locator('option')).toHaveText([
    'Not used',
    'Applications',
    'References & Outreach',
  ]);
  await select.selectOption('ds-foreign');
  await expect(page.getByText('no relation column to your tracker')).toBeVisible();
  await select.selectOption('ds-contacts');
  await expect(page.getByText('Linked to your tracker through “Application”')).toBeVisible();
  const stored = await worker.evaluate(
    async () => (await chrome.storage.local.get('settings')).settings as { contactsDb: string },
  );
  expect(stored.contactsDb).toBe('ds-contacts');
});

// Before the next test, which links a contacts database to the second tracker.
/** Setup's last step, with a tracker already chosen. */
async function openLastStep(dataSourceId: string) {
  await worker.evaluate(() => chrome.storage.local.clear());
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/setup.html`);
  await page.getByLabel('Notion token').fill('test-token');
  await page.getByRole('button', { name: 'Check token' }).click();
  await page.getByLabel('Database', { exact: true }).selectOption(dataSourceId);
  await page.getByRole('button', { name: 'Use this database' }).click();
  await expect(page.getByRole('heading', { name: 'Match fields' })).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  return page;
}

const savedContactsDb = () =>
  worker.evaluate(
    async () =>
      ((await chrome.storage.local.get('settings')).settings as { contactsDb?: string }).contactsDb,
  );

test('setup: "I already have one" picks the contacts database linked to the tracker', async () => {
  const page = await openLastStep('ds-mock');
  await page.getByRole('button', { name: 'I already have one' }).click();
  await expect(page.getByText('Linked to your tracker through “Application”')).toBeVisible();
  await expect(page.getByLabel('Contacts database')).toHaveValue('ds-contacts');
  expect(await savedContactsDb()).toBe('ds-contacts');
  // Picked the wrong one? It can be changed right there.
  await page.getByLabel('Contacts database').selectOption('');
  await expect.poll(savedContactsDb).toBe('');
  await page.getByRole('button', { name: 'Create one instead' }).click();
  await expect(page.getByRole('button', { name: 'Create a contacts database' })).toBeVisible();
  await page.close();
});

test('setup: "I already have one" opens the list when none is linked', async () => {
  const page = await openLastStep('ds-foreign');
  await page.evaluate(() => {
    const show = HTMLSelectElement.prototype.showPicker;
    HTMLSelectElement.prototype.showPicker = function () {
      document.body.dataset.opened = [...this.options].map((o) => o.text).join('|');
      show.call(this);
    };
  });
  await page.getByRole('button', { name: 'I already have one' }).click();
  // Opened with its choices already in it, and nothing chosen for you.
  await expect(page.locator('body')).toHaveAttribute('data-opened', /References & Outreach/);
  const select = page.getByLabel('Contacts database');
  await expect(select).toHaveValue('');
  await expect(page.locator('.status.error')).toHaveCount(0);
  await select.selectOption('ds-contacts');
  await expect.poll(savedContactsDb).toBe('ds-contacts');
  await page.close();
});

test('options: creates a contacts database ready to use, linked both ways', async () => {
  // Its own tracker, because the link adds a column to it.
  await setSettings({ dataSourceId: 'ds-foreign' });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/options.html`);
  await page.getByRole('button', { name: 'Create a contacts database' }).click();
  await expect(page.getByLabel('Page for contacts')).toHaveValue('page-root');
  const before = mock.databases.length;
  await page.getByRole('button', { name: 'Create it' }).click();
  await expect(page.getByText('Created “Contacts”')).toBeVisible();
  expect(mock.databases).toHaveLength(before + 1);
  const made = mock.databases.at(-1)!;
  expect(made.title).toBe('Contacts');
  expect(made.properties.Company).toMatchObject({ relation: { data_source_id: 'ds-foreign' } });
  await expect(page.getByLabel('Contacts database')).toHaveValue(/^ds-new-/);
  // Created once: the button is gone while a contacts database is in use.
  await expect(page.getByRole('button', { name: 'Create a contacts database' })).toHaveCount(0);
  await page.close();

  // The form uses it straight away.
  const form = await openFormFor(`${E2E_BASE}/job?id=new-people`);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await form.getByRole('button', { name: 'Add a contact' }).click();
  const job = `page-${mock.created.length}`;
  await expect(form.getByLabel('Status')).toHaveValue('To contact');
  await expect(form.getByText('no relation column')).toHaveCount(0);
  // Company is the link itself, so the job is named above the fields.
  await expect(form.getByLabel('Company')).toHaveCount(0);
  await expect(form.getByText('Contact for Wingtip · IT Specialist')).toBeVisible();
  await expect(form.getByText('Linked to this job')).toBeVisible();
  await form.getByLabel('Name', { exact: true }).fill('Ana Ruiz');
  await form.getByLabel('Type').selectOption('Personal referral');
  await form.getByRole('button', { name: 'Save contact' }).click();
  await expect(form.getByRole('heading', { name: 'Contact saved' })).toBeVisible();
  expect(mock.created.at(-1)!.properties).toMatchObject({
    Company: { relation: [{ id: job }] },
    Type: { select: { name: 'Personal referral' } },
    Status: { select: { name: 'To contact' } },
  });
  await form.close();
});

test('creating contacts with no page shared explains how to share one', async () => {
  await setSettings();
  mock.shared = false;
  try {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/options.html`);
    await page.getByRole('button', { name: 'Create a contacts database' }).click();
    await expect(page.getByRole('note')).toContainText('inside a page you share');
    await expect(page.getByRole('button', { name: 'Create it' })).toBeDisabled();
    // Sharing a page and coming back is enough.
    mock.shared = true;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('button', { name: 'Create it' })).toBeEnabled();
    await page.close();
  } finally {
    mock.shared = true;
  }
});

test('after saving a job, adds a contact linked to it with a follow-up in 7 days', async () => {
  await setSettings({ contactsDb: 'ds-contacts' });
  const form = await openFormFor(`${E2E_BASE}/job?id=with-contact`);
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await form.getByRole('button', { name: 'Add a contact' }).click();
  const jobPage = `page-${mock.created.length}`;

  await expect(form.getByLabel('Company')).toHaveValue('Wingtip');
  await expect(form.getByLabel('Status')).toHaveValue('To contact');
  await expect(form.getByLabel('Sent on')).toHaveValue('');

  await form.getByRole('button', { name: 'Save contact' }).click();
  await expect(form.getByRole('alert')).toContainText('Name is required.');

  await form.getByLabel('Name').fill('Ada Park');
  await form.getByLabel('Job title').fill('Recruiter');
  await form.getByLabel('LinkedIn').fill('linkedin.com/in/ada?trk=x');
  await form.getByLabel('Type').selectOption('Recruiter');
  await form.getByLabel('Status').selectOption('Sent');
  await expect(form.getByLabel('Sent on')).toHaveValue(day());
  await expect(form.getByLabel('Follow up on')).toHaveValue(day(7));
  await form.getByRole('button', { name: 'Save contact' }).click();
  await expect(form.getByRole('heading', { name: 'Contact saved' })).toBeVisible();

  const { parent, properties } = mock.created.at(-1)!;
  expect(parent).toEqual({ type: 'data_source_id', data_source_id: 'ds-contacts' });
  expect(properties).toEqual({
    Name: { title: [{ type: 'text', text: { content: 'Ada Park' } }] },
    'Job title': { rich_text: [{ type: 'text', text: { content: 'Recruiter' } }] },
    Company: { rich_text: [{ type: 'text', text: { content: 'Wingtip' } }] },
    LinkedIn: { url: 'https://www.linkedin.com/in/ada' },
    Type: { select: { name: 'Recruiter' } },
    Status: { status: { name: 'Sent' } },
    'Sent on': { date: { start: day() } },
    'Follow up on': { date: { start: day(7) } },
    Application: { relation: [{ id: jobPage }] },
  });

  // A second person starts from an empty form.
  await form.getByRole('button', { name: 'Add another' }).click();
  await expect(form.getByLabel('Name')).toHaveValue('');
  await expect(form.getByLabel('Company')).toHaveValue('Wingtip');
});

test('the Contact typed on the job starts the contact, and nothing is saved until you say so', async () => {
  await setSettings({ contactsDb: 'ds-contacts' });
  const url = `${E2E_BASE}/job?id=typed-contact`;
  const form = await openFormFor(url);
  await form.getByLabel('Contact', { exact: true }).fill('Ana Ruiz, recruiter, ana@wingtip.com');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  const offer = form.getByRole('button', { name: 'Add Ana Ruiz to contacts' });
  await expect(offer).toBeVisible();
  const before = mock.created.length;
  await offer.click();
  await expect(form.getByText('Contact for Wingtip · IT Specialist')).toBeVisible();
  await expect(form.getByText('Linked to this job')).toBeVisible();
  // No empty gap under the name, however tall the panel is.
  await form.setViewportSize({ width: 400, height: 1100 });
  expect((await form.locator('.field.title').boundingBox())!.height).toBeLessThan(60);
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('Ana Ruiz');
  await expect(form.getByLabel('Type')).toHaveValue('Recruiter');
  await expect(form.getByLabel('Email')).toHaveValue('ana@wingtip.com');

  // Just the end of a profile's address is enough, once you leave the box or save.
  const linkedin = form.getByLabel('LinkedIn');
  await linkedin.fill('Ana Ruiz');
  await form.getByRole('button', { name: 'Save contact' }).click();
  await expect(form.getByRole('alert')).toContainText('LinkedIn');
  expect(mock.created).toHaveLength(before);
  await linkedin.fill('anaruiz');
  await linkedin.blur();
  await expect(linkedin).toHaveValue('https://www.linkedin.com/in/anaruiz');
  await linkedin.fill('@ana-ruiz');
  await linkedin.press('ControlOrMeta+Enter');
  await expect(form.getByRole('heading', { name: 'Contact saved' })).toBeVisible();
  expect(mock.created).toHaveLength(before + 1);
  expect(mock.created.at(-1)!.properties).toMatchObject({
    LinkedIn: { url: 'https://www.linkedin.com/in/ana-ruiz' },
    Type: { select: { name: 'Recruiter' } },
    Application: { relation: [{ id: `page-${before}` }] },
  });

  // The same person isn't offered twice.
  await form.getByRole('button', { name: 'Add another' }).click();
  await expect(form.getByLabel('Name', { exact: true })).toHaveValue('');
  await expect(form.getByLabel('Email')).toHaveValue('');
  await form.getByRole('button', { name: 'Back' }).click();
  await expect(form.getByRole('button', { name: 'Add another contact' })).toBeVisible();
  await form.close();

  // Later, on the same posting: the row's own Contact, with what you changed kept over it.
  let again = await openFormFor(url);
  await again.getByRole('button', { name: 'Add a contact' }).click();
  await expect(again.getByLabel('Name', { exact: true })).toHaveValue('Ana Ruiz');
  await again.getByLabel('Name', { exact: true }).fill('Ana R. Ruiz');
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        JSON.stringify((await chrome.storage.session.get('contactDrafts')).contactDrafts ?? {}),
      ),
    )
    .toContain('Ana R. Ruiz');
  await again.close();
  again = await openFormFor(url);
  await again.getByRole('button', { name: 'Add a contact' }).click();
  await expect(again.getByLabel('Name', { exact: true })).toHaveValue('Ana R. Ruiz');
  await expect(again.getByLabel('Email')).toHaveValue('ana@wingtip.com');

  // A box emptied by hand stays empty.
  await again.getByLabel('Email').fill('');
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        JSON.stringify((await chrome.storage.session.get('contactDrafts')).contactDrafts ?? {}),
      ),
    )
    .not.toContain('ana@wingtip.com');
  await again.close();
  again = await openFormFor(url);
  await again.getByRole('button', { name: 'Add a contact' }).click();
  await expect(again.getByLabel('Name', { exact: true })).toHaveValue('Ana R. Ruiz');
  await expect(again.getByLabel('Email')).toHaveValue('');
  await again.close();
});

test('a job already logged takes contacts too, and a closed popup keeps what was typed', async () => {
  await setSettings({ contactsDb: 'ds-contacts' });
  const url = `${E2E_BASE}/job?id=logged-before`;
  const first = await openFormFor(url);
  await first.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(first.getByRole('heading', { name: /today/ })).toBeVisible();
  const jobPage = `page-${mock.created.length}`;

  const second = await openFormFor(url);
  await second.getByRole('button', { name: 'Add a contact' }).click();
  await second.getByLabel('Name').fill('Sam Ortiz');
  await expect
    .poll(() =>
      worker.evaluate(async () =>
        JSON.stringify((await chrome.storage.session.get('contactDrafts')).contactDrafts ?? {}),
      ),
    )
    .toContain('Sam Ortiz');
  await second.close();

  const third = await openFormFor(url);
  await third.getByRole('button', { name: 'Add a contact' }).click();
  await expect(third.getByLabel('Name')).toHaveValue('Sam Ortiz');
  await third.getByRole('button', { name: 'Save contact' }).click();
  await expect(third.getByRole('heading', { name: 'Contact saved' })).toBeVisible();
  expect(mock.created.at(-1)!.properties['Application']).toEqual({ relation: [{ id: jobPage }] });
});

test('split mode stays open after saving a job so a contact can be added', async () => {
  await setSettings({ contactsDb: 'ds-contacts', mode: 'split' });
  const form = await openFormFor(`${E2E_BASE}/job?id=split`, '&mode=split');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Add a contact' })).toBeVisible();
  await form.waitForTimeout(2000); // longer than the 1.5 s auto-close
  await expect(form.getByRole('button', { name: 'Add a contact' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
});

// Only used inside worker.evaluate() callbacks, which run in the extension.
declare const chrome: {
  storage: Record<
    'local' | 'session',
    {
      clear: () => Promise<void>;
      get: (key: string) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    }
  >;
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
};
