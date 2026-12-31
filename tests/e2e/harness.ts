import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { E2E_BASE, E2E_PORT, EXT_PATH } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

export interface StoredDb {
  dataSourceId: string;
  map: Record<string, string>;
  fieldOrder: string[];
  hidden: string[];
  sizes: Record<string, string>;
}

/** The author's tracker as stored before tiles existed (no `sizes`), plus `extra`. */
export const db = (extra: object = {}, dataSourceId = 'ds-mock', title = 'Job Tracker') => ({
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

/** The field's box in the form, by its label. */
export const field = (form: Page, label: string): Locator =>
  form.locator('.fields > .field').filter({
    has: form.locator('.label-text', { hasText: new RegExp(`^${label}$`) }),
  });

/** A tile in edit mode, by its accessible name ("Salary, Half"). */
export const tile = (form: Page, name: string | RegExp): Locator =>
  form.getByRole('application', { name: 'Form fields' }).getByRole('button', { name });

export async function editLayout(form: Page) {
  await form.getByRole('button', { name: 'Edit layout' }).click();
  await expect(form.getByRole('button', { name: 'Done' })).toBeVisible();
}

/** Today (local) plus `days`, as YYYY-MM-DD. */
export function dateIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
}

/** Starts the mock Notion and a browser with the extension for a test file. */
export function setupExtension() {
  const env = {} as {
    context: BrowserContext;
    worker: Worker;
    extensionId: string;
    mock: MockNotion;
  };
  let profileDir = '';

  test.beforeAll(async () => {
    env.mock = await startMockNotion(E2E_PORT);
    profileDir = mkdtempSync(join(tmpdir(), 'tachion-e2e-'));
    env.context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`],
    });
    env.worker =
      env.context.serviceWorkers()[0] ?? (await env.context.waitForEvent('serviceworker'));
    env.extensionId = new URL(env.worker.url()).host;
  });

  test.afterAll(async () => {
    await env.context?.close();
    await env.mock?.close();
    if (profileDir) rmSync(profileDir, { recursive: true, force: true });
  });

  return {
    env,
    /** Clears everything stored and starts from these databases. */
    async setDatabases(databases: object[], extra: object = {}) {
      await env.worker.evaluate(
        async (settings) => {
          await chrome.storage.local.clear();
          await chrome.storage.session.clear();
          await chrome.storage.local.set({ settings });
        },
        { notionToken: 'test-token', mode: 'popup', databases, activeDb: 'ds-mock', ...extra },
      );
    },
    async storedSettings(): Promise<Record<string, unknown> & { databases: StoredDb[] }> {
      return (await env.worker.evaluate(
        async () => (await chrome.storage.local.get('settings')).settings,
      )) as never;
    },
    /** Opens a job page and the form for it, at popup size. */
    async openForm(path: string) {
      const jobUrl = `${E2E_BASE}${path}`;
      const job = await env.context.newPage();
      await job.goto(jobUrl);
      const tabId = await env.worker.evaluate(
        async (url) => (await chrome.tabs.query({ url }))[0]?.id,
        jobUrl,
      );
      const form = await env.context.newPage();
      await form.setViewportSize({ width: 400, height: 600 });
      await form.goto(`chrome-extension://${env.extensionId}/form.html?tabId=${tabId}`);
      await expect(form.getByLabel('Company', { exact: true })).toBeVisible();
      return form;
    },
  };
}

// Types for the service-worker callbacks above (they run in the extension, not in Node).
declare const chrome: {
  storage: {
    local: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: string) => Promise<Record<string, unknown>>;
      clear: () => Promise<void>;
    };
    session: { clear: () => Promise<void> };
  };
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
};
