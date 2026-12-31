import { chromium, expect, test, type BrowserContext, type Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * The keyboard shortcut. Playwright's key presses go to the page, not to the browser, so these
 * check what the browser registered and what the options page says, not the key press itself.
 */
const EXT_PATH = resolve(import.meta.dirname, '../../.output/e2e/chrome-mv3');

let context: BrowserContext;
let worker: Worker;
let optionsUrl: string;
let profileDir: string;

test.beforeAll(async () => {
  profileDir = mkdtempSync(join(tmpdir(), 'tachion-e2e-'));
  context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXT_PATH}`, `--load-extension=${EXT_PATH}`],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  optionsUrl = `chrome-extension://${new URL(worker.url()).host}/options.html`;
});

test.afterAll(async () => {
  await context?.close();
  if (profileDir) rmSync(profileDir, { recursive: true, force: true });
});

test('the browser registers the shortcut and options shows it', async () => {
  const commands = await worker.evaluate(() => chrome.commands.getAll());
  expect(commands.map((c) => c.name)).toEqual(['_execute_action']);
  const shortcut = commands[0]!.shortcut!;
  expect(shortcut).toMatch(/J$/);

  const page = await context.newPage();
  await page.goto(optionsUrl);
  await expect(page.locator('.shortcut')).toContainText(shortcut);
  await expect(page.locator('.shortcut')).toContainText('chrome://extensions/shortcuts');
  const [opened] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Change shortcut' }).click(),
  ]);
  await expect.poll(() => opened.url()).toContain('://extensions/shortcuts');
  await opened.close();
  await page.close();
});

test('options says so when no shortcut is assigned', async () => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    chrome.commands.getAll = async () => [{ name: '_execute_action', shortcut: '' }];
  });
  await page.goto(optionsUrl);
  await expect(page.locator('.shortcut')).toContainText('No shortcut is set');
  await expect(page.getByRole('button', { name: 'Set a shortcut' })).toBeVisible();
  await page.close();
});

test('split mode leaves the popup empty, so the shortcut reaches onClicked', async () => {
  const popup = () => worker.evaluate(() => chrome.action.getPopup({}));
  const setMode = (mode: string) =>
    worker.evaluate((m) => chrome.storage.local.set({ settings: { mode: m } }), mode);
  await setMode('split');
  await expect.poll(popup).toBe('');
  expect(await worker.evaluate(() => chrome.action.onClicked.hasListeners())).toBe(true);
  await setMode('popup');
  await expect.poll(popup).toContain('form.html');
});

// Types for the callbacks above (they run in the extension, not in Node).
declare const chrome: {
  commands: { getAll: () => Promise<{ name?: string; shortcut?: string }[]> };
  action: {
    getPopup: (d: object) => Promise<string>;
    onClicked: { hasListeners: () => boolean };
  };
  storage: { local: { set: (items: Record<string, unknown>) => Promise<void> } };
};
