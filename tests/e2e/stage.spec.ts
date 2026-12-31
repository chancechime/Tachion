import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { E2E_BASE, E2E_PORT } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

/** "Update stage" on the "Already logged" banner. */
const EXT_PATH = resolve(import.meta.dirname, '../../.output/e2e/chrome-mv3');
const JOB = `${E2E_BASE}/job?id=stage`;

let context: BrowserContext;
let worker: Worker;
let extensionId: string;
let mock: MockNotion;
let profileDir: string;

test.beforeAll(async () => {
  mock = await startMockNotion(E2E_PORT);
  // The posting is already in the tracker.
  mock.created.push({
    parent: { type: 'data_source_id', data_source_id: 'ds-mock' },
    properties: {
      'Company ': { title: [{ type: 'text', text: { content: 'Wingtip' } }] },
      Link: { url: JOB },
      'Interview Stage ': { status: { name: 'Applied ' } },
    },
  });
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

async function openForm(hidden: string[] = [], map: Record<string, string> = {}) {
  await worker.evaluate(
    async ([hiddenFields, columns]) => {
      await chrome.storage.local.clear();
      await chrome.storage.local.set({
        settings: {
          notionToken: 'test-token',
          mode: 'popup',
          activeDb: 'ds-mock',
          databases: [
            {
              dataSourceId: 'ds-mock',
              title: 'Tracker',
              map: columns,
              fieldOrder: [],
              hidden: hiddenFields,
              defaultStage: '',
              defaultTier: '',
              defaultBase: '',
            },
          ],
        },
      });
    },
    [hidden, map] as const,
  );
  const job = await context.newPage();
  await job.goto(JOB);
  const tabId = await worker.evaluate(
    async (url) => (await chrome.tabs.query({ url }))[0]?.id,
    JOB,
  );
  const form = await context.newPage();
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}`);
  await expect(form.getByRole('alert')).toContainText('Already logged (Wingtip)');
  return {
    form,
    close: async () => {
      await form.close();
      await job.close();
    },
  };
}

test('changes only the stage, only on the button; a failure can be retried', async () => {
  const { form, close } = await openForm();
  const banner = form.locator('.stage-update');
  const choose = form.getByLabel('Change logged stage');
  const button = form.getByRole('button', { name: 'Update stage' });
  await expect(banner).toContainText('Stage: Applied');
  await expect(button).toBeDisabled();
  await expect(choose.locator('option')).toHaveText([
    'Change to…',
    'Not Applied',
    'Offer',
    'Rejected',
  ]);

  await form.getByLabel('Contact').fill('Sam, recruiter');
  await choose.selectOption('Offer ');
  await expect(button).toBeEnabled();
  expect(mock.updated).toHaveLength(0);

  // Notion fails: the error shows in place and the choice stays.
  mock.failUpdates = true;
  await button.click();
  await expect(banner.getByRole('status')).toContainText('Unexpected error occurred.');
  await expect(banner).toContainText('Stage: Applied');
  await expect(choose).toHaveValue('Offer ');

  mock.failUpdates = false;
  await button.click();
  await expect(banner.getByRole('status')).toHaveText('Stage updated.');
  await expect(banner).toContainText('Stage: Offer');
  expect(mock.updated).toEqual([
    { id: 'page-1', properties: { 'Interview Stage ': { status: { name: 'Offer ' } } } },
  ]);

  // What was typed is still there; no row was added and nothing was counted.
  await expect(form.getByLabel('Contact')).toHaveValue('Sam, recruiter');
  expect(mock.created).toHaveLength(1);
  await expect(form.locator('.today-chip')).toHaveCount(0);
  expect(await worker.evaluate(() => chrome.storage.local.get('tally'))).toEqual({});

  // The background refuses a stage the column doesn't have.
  const refused = await form.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'updateStage', pageId: 'page-1', stage: 'Hired' }),
  );
  expect(refused).toMatchObject({ ok: false, error: expect.stringContaining('isn’t an option') });
  expect(mock.updated).toHaveLength(1);
  await close();

  // Reopening reads the new stage from Notion.
  const again = await openForm();
  await expect(again.form.locator('.stage-update')).toContainText('Stage: Offer');
  await again.close();
});

test('no stage control when Stage is ticked off', async () => {
  const { form, close } = await openForm(['stage']);
  await expect(form.getByLabel('Source')).toBeVisible();
  await expect(form.locator('.stage-update')).toHaveCount(0);
  await close();
});

test('pointing Stage at another column in the layout editor re-reads the logged stage', async () => {
  // Base's column is free, so Stage can move to it.
  const { form, close } = await openForm([], {
    company: 'Company ',
    link: 'Link',
    stage: 'Interview Stage ',
  });
  const banner = form.locator('.stage-update');
  await expect(banner).toContainText('Stage: Offer');
  await form.getByLabel('Change logged stage').selectOption('Applied ');

  await form.getByRole('button', { name: 'Edit layout' }).click();
  await form.getByLabel('Writes to Notion column').selectOption('Base');
  await form.getByRole('button', { name: 'Done' }).click();

  // The row has nothing in Base, and the choice from the old column is gone.
  await expect(banner).toContainText('Stage: none');
  await expect(form.getByLabel('Change logged stage')).toHaveValue('');
  await expect(form.getByRole('button', { name: 'Update stage' })).toBeDisabled();
  await close();
});

// Types for the callbacks above (they run in the extension, not in Node).
declare const chrome: {
  storage: {
    local: {
      clear: () => Promise<void>;
      get: (key: string) => Promise<Record<string, unknown>>;
      set: (items: Record<string, unknown>) => Promise<void>;
    };
  };
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
  runtime: { sendMessage: (msg: unknown) => Promise<unknown> };
};
