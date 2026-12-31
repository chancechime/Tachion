import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type FrameLocator,
  type Page,
  type Worker,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { E2E_BASE, E2E_PORT } from './constants';
import { startMockNotion, type MockNotion } from './mock-notion';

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

test.beforeEach(async () => {
  mock.failQuery = false;
  await setSettings();
});

/** Settings without the applied ones, as an existing user has them: the defaults apply. */
async function setSettings(extra: Record<string, unknown> = {}) {
  await worker.evaluate(async (settings) => chrome.storage.local.set({ settings }), {
    notionToken: 'test-token',
    dataSourceId: 'ds-mock',
    mode: 'popup',
    followUpDays: 7,
    defaultTier: '2 Reachable',
    defaultStage: 'Applied ',
    ...extra,
  });
}

const tally = () =>
  worker.evaluate(async () => {
    const got = await chrome.storage.local.get('tally');
    return (got.tally as { total: number } | undefined)?.total ?? 0;
  });

/** Waits until the background remembers the posting, as it does while you read it. */
async function openPosting(path: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${E2E_BASE}${path}`);
  await seen(path);
  return page;
}
const seen = (path: string) =>
  expect
    .poll(() =>
      worker.evaluate(async (p) => {
        const got = await chrome.storage.session.get('applied');
        const visits = (got.applied as { visits: { url: string }[] } | undefined)?.visits ?? [];
        return visits.some((v) => v.url.endsWith(p));
      }, path),
    )
    .toBe(true);

const cardOf = (page: Page | FrameLocator) => page.locator('tachion-root .applied');
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('Greenhouse: asks after applying and saves only on Save', async () => {
  const before = mock.created.length;
  const page = await openPosting('/job-greenhouse/wingtip/jobs/101');
  const card = cardOf(page);
  await expect(card).toBeHidden();

  await page.locator('#submit').click();
  await expect(card).toContainText('Applied?');
  await expect(card).toContainText('Data Analyst · Wingtip');
  await expect(page.locator('tachion-root [role="status"]')).toContainText('Applied?');
  expect(mock.created).toHaveLength(before);

  // Above the circle, not over it.
  const [cardBox, bubbleBox] = await Promise.all([
    card.boundingBox(),
    page.locator('tachion-root .bubble').boundingBox(),
  ]);
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(bubbleBox!.y);

  // A script on the page can't press Save.
  await page.evaluate(() => {
    const root = document.querySelector('tachion-root')!.shadowRoot!;
    root.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
  });
  await page.waitForTimeout(300);
  expect(mock.created).toHaveLength(before);

  // With the keyboard.
  await card.getByRole('button', { name: 'Save' }).focus();
  await page.keyboard.press('Enter');
  await expect(card).toContainText('Saved to Notion');
  expect(mock.created).toHaveLength(before + 1);
  expect(mock.created.at(-1)!.properties).toMatchObject({
    'Company ': { title: [{ text: { content: 'Wingtip' } }] },
    'Position/Role': { multi_select: [{ name: 'Data Analyst' }] },
    Link: { url: `${E2E_BASE}/job-greenhouse/wingtip/jobs/101` },
    'Interview Stage ': { status: { name: 'Applied ' } },
    'Location ': { multi_select: [{ name: 'Austin' }] },
    Base: { select: { name: 'DATA' } },
    Tier: { select: { name: '2 Reachable' } },
  });
  await expect(page.locator('tachion-root .bubble')).toHaveClass(/logged/);
  await page.reload();
  await page.waitForTimeout(800);
  await expect(card).toBeHidden();
  await page.close();
});

test('Lever: works across full page loads; a dismissed card stays dismissed', async () => {
  const before = mock.created.length;
  const path = `/job-lever/wingtip/${uuid(1)}`;
  const page = await openPosting(path);
  await page.locator('#apply').click();
  await page.locator('#submit').click();
  await expect(page).toHaveURL(/\/thanks/);
  const card = cardOf(page);
  // City came from the posting; the confirmation page doesn't have it.
  await expect(card).toContainText('Data Analyst · Wingtip');

  // Esc, with focus inside, closes it.
  await card.getByRole('button', { name: 'Save' }).focus();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await page.reload();
  await page.waitForTimeout(800);
  await expect(card).toBeHidden();
  expect(mock.created).toHaveLength(before);
  await page.close();
});

test('Ashby: notices the form being replaced; already logged adds nothing', async () => {
  const path = `/job-ashby/wingtip/${uuid(2)}`;
  const first = await openPosting(path);
  await first.locator('#submit').click();
  await cardOf(first).getByRole('button', { name: 'Save' }).click();
  await expect(cardOf(first)).toContainText('Saved to Notion');
  await first.close();
  const rows = mock.created.length;

  // As after restarting the browser: Tachion forgot, Notion didn't.
  await worker.evaluate(() => chrome.storage.session.clear());
  const again = await openPosting(path);
  await again.locator('#submit').click();
  await expect(cardOf(again)).toContainText('Already logged');
  await expect(cardOf(again).getByRole('button', { name: 'Save' })).toHaveCount(0);
  expect(mock.created).toHaveLength(rows);
  await again.close();
});

test('no card without the posting, on a list of applications, or with the card off', async () => {
  const direct = await context.newPage();
  await direct.goto(`${E2E_BASE}/job-greenhouse/wingtip/jobs/300/confirmation`);
  await direct.waitForTimeout(800);
  await expect(cardOf(direct)).toBeHidden();
  await direct.close();

  const list = await openPosting('/job-greenhouse/wingtip/jobs/301');
  await list.goto(`${E2E_BASE}/job-my-applications`);
  await list.waitForTimeout(800);
  await expect(cardOf(list)).toBeHidden();
  await list.close();

  const off = await openPosting('/job-greenhouse/wingtip/jobs/302');
  await setSettings({ appliedCard: false });
  await off.locator('#submit').click();
  await off.waitForTimeout(1000);
  await expect(cardOf(off)).toBeHidden();
  await off.close();
});

test('silent logging is off by default, then logs with Undo once switched on in options', async () => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(options.getByLabel('Ask to save after I apply')).toBeChecked();
  const lever = options.getByRole('checkbox', { name: 'Lever', exact: true });
  await expect(lever).not.toBeChecked();
  await expect(
    options.getByRole('checkbox', { name: 'Greenhouse', exact: true }),
  ).not.toBeChecked();
  // Controlled by storage, so it shows as ticked once saved.
  await lever.click();
  await expect(lever).toBeChecked();
  await expect(options.getByText('Saved', { exact: true })).toBeVisible();
  await options.close();

  const before = mock.created.length;
  const count = await tally();
  const asked = mock.claudeRequests.length;
  const page = await openPosting(`/job-lever/wingtip/${uuid(3)}`);
  await page.locator('#apply').click();
  await page.locator('#submit').click();
  const card = cardOf(page);
  await expect(card).toContainText('Logged');
  expect(mock.created).toHaveLength(before + 1);
  expect(await tally()).toBe(count + 1);

  // A reload shows the notice again and writes nothing.
  await page.reload();
  await expect(card).toContainText('Logged');
  expect(mock.created).toHaveLength(before + 1);

  await card.getByRole('button', { name: 'Undo' }).click();
  await expect(card).toContainText('Removed from Notion');
  expect(mock.archived).toEqual([`page-${before + 1}`]);
  expect(await tally()).toBe(count);
  expect(mock.claudeRequests).toHaveLength(asked);
  await page.close();

  // Greenhouse wasn't ticked, so it still asks.
  const other = await openPosting('/job-greenhouse/wingtip/jobs/400');
  await other.locator('#submit').click();
  await expect(cardOf(other)).toContainText('Applied?');
  expect(mock.created).toHaveLength(before + 1);
  await other.close();
});

test('silent logging asks when the duplicate check fails', async () => {
  await setSettings({ appliedSilent: ['greenhouse'] });
  const before = mock.created.length;
  const page = await openPosting('/job-greenhouse/wingtip/jobs/500');
  mock.failQuery = true;
  await page.locator('#submit').click();
  await expect(cardOf(page)).toContainText('Not logged yet');
  expect(mock.created).toHaveLength(before);
  mock.failQuery = false;
  await cardOf(page).getByRole('button', { name: 'Save' }).click();
  await expect(cardOf(page)).toContainText('Saved to Notion');
  expect(mock.created).toHaveLength(before + 1);
  await page.close();
});

test('embedded on a company page: card in view, Website from the company', async () => {
  const path = `/job-ashby/wingtip/${uuid(4)}`;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1200, height: 700 });
  await page.goto(`http://localhost:${E2E_PORT}/company?frame=${path}`);
  await seen(path);
  await page.evaluate(() => window.scrollTo(0, 1250));
  const embed = page.frameLocator('#ashby_embed_iframe');
  await embed.locator('#submit').click();
  const card = cardOf(embed);
  await expect(card).toContainText('Applied?');
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      return box && box.y >= 0 && box.y + box.height <= 700;
    })
    .toBe(true);
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Saved to Notion');
  expect(mock.created.at(-1)!.properties).toMatchObject({
    Link: { url: `${E2E_BASE}${path}` },
    Website: { rich_text: [{ text: { content: 'localhost' } }] },
  });
  await page.close();
});

test('Edit first opens the form with the remembered job, and the card steps aside', async () => {
  const page = await openPosting('/job-greenhouse/wingtip/jobs/600');
  await page.locator('#submit').click();
  const card = cardOf(page);
  await card.getByRole('button', { name: 'Edit first' }).click();
  const panel = page.frameLocator('tachion-root iframe');
  await expect(panel.getByLabel('Company', { exact: true })).toHaveValue('Wingtip');
  await expect(panel.locator('.chip', { hasText: 'Data Analyst' })).toBeVisible();
  await expect(card).toBeHidden();

  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(mock.created.at(-1)!.properties.Link).toEqual({
    url: `${E2E_BASE}/job-greenhouse/wingtip/jobs/600`,
  });
  await panel.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(300);
  await expect(card).toBeHidden();
  await page.close();
});

test('card follows the device theme', async () => {
  const page = await openPosting('/job-greenhouse/wingtip/jobs/700');
  await page.locator('#submit').click();
  const save = cardOf(page).getByRole('button', { name: 'Save' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(cardOf(page)).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(save).toHaveCSS('background-color', 'rgb(201, 74, 12)');
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await expect(cardOf(page)).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(save).toHaveCSS('background-color', 'rgb(91, 140, 255)');
  await expect(cardOf(page)).toHaveCSS('animation-name', 'none');
  await page.close();
});

// Types for the service-worker callbacks above (they run in the extension, not in Node).
declare const chrome: {
  storage: {
    local: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: string) => Promise<Record<string, unknown>>;
    };
    session: {
      get: (key: string) => Promise<Record<string, unknown>>;
      clear: () => Promise<void>;
    };
  };
};
