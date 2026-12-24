import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { E2E_BASE, E2E_PORT } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

const EXT_PATH = resolve(import.meta.dirname, '../../.output/e2e/chrome-mv3');
const GOOGLE = 'https://www.google.com/search?q=jobs';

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
  // Never reach the real Google from tests.
  await context.route('https://www.google.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>Google</title>' }),
  );
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  extensionId = new URL(worker.url()).host;
  await worker.evaluate(() =>
    chrome.storage.local.set({
      settings: {
        notionToken: 'test-token',
        dataSourceId: 'ds-mock',
        mode: 'popup',
        anthropicKey: 'test-key',
        claudeAuto: true,
      },
    }),
  );
});

test.afterAll(async () => {
  await context?.close();
  await mock?.close();
  if (profileDir) rmSync(profileDir, { recursive: true, force: true });
});

async function openFor(url: string) {
  const page = await context.newPage();
  await page.goto(url);
  const tabId = await worker.evaluate(
    async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id,
    url,
  );
  expect(tabId).toBeTruthy();
  const form = await context.newPage();
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}`);
  return form;
}

test('on Google the form opens on the search, builds the query and opens the results', async () => {
  const form = await openFor(GOOGLE);
  const submit = form.getByRole('button', { name: 'Search Google' });
  await submit.click();
  await expect(form.getByRole('alert')).toHaveText('Type a position first.');

  await form.getByLabel('Position', { exact: true }).fill('data analyst, business analyst');
  await form.getByLabel('Location').fill('Los Angeles, CA');
  await form.getByLabel('Include remote').check();
  await form.getByLabel('Keywords (optional)').fill('-senior');
  await form.getByRole('radio', { name: 'Month' }).click();
  for (const site of ['Greenhouse', 'Workday']) await form.getByLabel(site).uncheck();

  const opened = context.waitForEvent('page');
  await form.getByLabel('Position', { exact: true }).press('Enter');
  const results = await opened;
  await results.waitForURL('https://www.google.com/search?**');
  const url = new URL(results.url());
  expect(url.searchParams.get('q')).toBe(
    '(site:jobs.lever.co OR site:jobs.ashbyhq.com) ("data analyst" OR "business analyst") ("Los Angeles" OR "remote") -"senior"',
  );
  expect(url.searchParams.get('tbs')).toBe('qdr:m');
  // Claude is on, but a search page is never read or sent.
  expect(mock.claudeRequests).toHaveLength(0);
  await results.close();
  await form.close();
});

test('on a posting it opens the form; switching to the search and back keeps edits', async () => {
  const form = await openFor(`${E2E_BASE}/job?id=find`);
  await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Wingtip');
  await form.getByLabel('Company', { exact: true }).fill('Wingtip Toys');
  await expect.poll(() => mock.claudeRequests.length).toBe(1);

  await form.getByRole('button', { name: 'Find jobs' }).click();
  // The last search is remembered.
  await expect(form.getByLabel('Position', { exact: true })).toHaveValue(
    'data analyst, business analyst',
  );
  await expect(form.getByLabel('Company', { exact: true })).toBeHidden();

  await form.getByRole('button', { name: 'Log a job' }).click();
  await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Wingtip Toys');
  expect(mock.claudeRequests).toHaveLength(1);
  await form.close();
});

// Types for the service-worker callbacks above (they run in the extension, not in Node).
declare const chrome: {
  storage: { local: { set: (items: Record<string, unknown>) => Promise<void> } };
  tabs: { query: (q: object) => Promise<{ id?: number; url?: string }[]> };
};
