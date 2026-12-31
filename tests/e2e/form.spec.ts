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
  await setSettings();
});

const BASE_SETTINGS = {
  notionToken: 'test-token',
  dataSourceId: 'ds-mock',
  mode: 'popup',
  followUpDays: 7,
  defaultTier: '2 Reachable',
  defaultBase: 'GENERAL',
  defaultStage: 'Applied ',
};

/** Writes settings through the service worker; `extra` is merged over BASE_SETTINGS. */
async function setSettings(extra: Record<string, unknown> = {}) {
  await worker.evaluate(
    async (settings) => {
      await chrome.storage.local.set({ settings });
    },
    { ...BASE_SETTINGS, ...extra },
  );
}

test.afterAll(async () => {
  await context?.close();
  await mock?.close();
  if (profileDir) rmSync(profileDir, { recursive: true, force: true });
});

async function openFormFor(jobUrl: string) {
  const job = await context.newPage();
  await job.goto(jobUrl);
  const tabId = await worker.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return tab?.id;
  }, jobUrl);
  expect(tabId).toBeTruthy();
  const form = await context.newPage();
  await form.goto(`chrome-extension://${extensionId}/form.html?tabId=${tabId}`);
  return form;
}

test('prefills from the page, edits roles, saves to Notion, then flags the duplicate', async () => {
  const jobUrl = `${E2E_BASE}/job?utm_source=newsletter`;
  const form = await openFormFor(jobUrl);

  // Prefill from JSON-LD + defaults
  await expect(form.getByLabel('Company')).toHaveValue('Wingtip');
  await expect(form.locator('.chip', { hasText: 'IT Specialist' })).toBeVisible();
  await expect(form.locator('.chip', { hasText: 'Austin' })).toBeVisible();
  await expect(form.getByLabel('Salary')).toHaveValue('$70,000');
  await expect(form.getByLabel('Source')).toHaveValue('Direct');
  await expect(form.getByLabel('Stage')).toHaveValue('Applied ');
  // "IT Specialist" matches the SUPPORT title rule (lib/base.ts).
  await expect(form.getByLabel('Resume')).toHaveValue('SUPPORT');
  await expect(form.getByRole('radio', { name: '2 Reachable' })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // One role only: picking another replaces it; a typed one is added as a new option
  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  await roles.fill('data an');
  await form.getByRole('option', { name: 'Junior Data Analyst' }).click();
  await expect(form.locator('.chip', { hasText: 'IT Specialist' })).toHaveCount(0);
  await roles.fill('Robot Wrangler');
  await roles.press('Enter');
  await expect(form.locator('.chip-new', { hasText: 'Robot Wrangler' })).toBeVisible();
  await expect(form.locator('.field', { hasText: 'Position/Role' }).locator('.chip')).toHaveCount(
    1,
  );

  await form.getByRole('radio', { name: 'Hybrid' }).click();
  await form.getByLabel('Tier').getByRole('radio', { name: '1 Want' }).click();

  await form.getByRole('button', { name: 'Save', exact: true }).click();
  // The first save of the day is counted and cheered.
  await expect(form.getByRole('heading', { name: 'First one today. Nice start!' })).toBeVisible();
  await expect(form.getByText('Saved to Notion')).toBeVisible();
  await expect(form.getByText('1 application in all')).toBeVisible();
  await expect(form.getByRole('link', { name: 'Open in Notion' })).toHaveAttribute(
    'href',
    'https://www.notion.so/page-1',
  );

  expect(mock.created).toHaveLength(1);
  const { parent, properties } = mock.created[0]!;
  expect(parent).toEqual({ type: 'data_source_id', data_source_id: 'ds-mock' });
  expect(properties['Company ']).toEqual({
    title: [{ type: 'text', text: { content: 'Wingtip' } }],
  });
  expect(properties['Position/Role']).toEqual({
    multi_select: [{ name: 'Robot Wrangler' }],
  });
  expect(properties['Link']).toEqual({ url: `${E2E_BASE}/job` });
  expect(properties['Location ']).toEqual({
    multi_select: [{ name: 'Hybrid ' }, { name: 'Austin' }],
  });
  expect(properties['Interview Stage ']).toEqual({ status: { name: 'Applied ' } });
  expect(properties['Tier']).toEqual({ select: { name: '1 Want' } });
  expect(properties['Salary']).toEqual({ number: 70000 });
  expect(properties['Source']).toEqual({ select: { name: 'Direct' } });

  // Opening the same posting again shows the duplicate banner and guards Save
  const again = await openFormFor(`${E2E_BASE}/job`);
  await expect(again.getByRole('alert')).toContainText('Already logged (Wingtip)');
  const saveAnyway = again.getByRole('button', { name: 'Save anyway' });
  await saveAnyway.click();
  await expect(again.getByRole('button', { name: 'Confirm: save duplicate' })).toBeVisible();
  expect(mock.created).toHaveLength(1);
  // The header shows today's count; the unconfirmed duplicate didn't add to it.
  await expect(again.locator('.today-chip')).toHaveText('1 today');
  await expect(again.locator('.today-chip')).toHaveAttribute(
    'title',
    '1 application logged today, 1 in all',
  );
});

test('keeps unsaved edits when the popup closes and restores them on reopen', async () => {
  const jobUrl = `${E2E_BASE}/job?id=draft`;
  const link = jobUrl; // `id` is not a tracking param, so the normalized link is unchanged
  const readDraft = () =>
    worker.evaluate(async (key) => {
      const got = await chrome.storage.session.get('drafts');
      const drafts = (got.drafts ?? {}) as Record<string, { values: { company: string } }>;
      return drafts[key]?.values.company ?? null;
    }, link);

  const form = await openFormFor(jobUrl);
  await expect(form.getByLabel('Company')).toHaveValue('Wingtip');
  await form.getByLabel('Company').fill('Wingtip Labs');
  await form.getByLabel('Contact').fill('Sam, recruiter');
  await expect.poll(readDraft).toBe('Wingtip Labs');

  // Losing focus closes a real toolbar popup without running any of our close code.
  await form.close();

  const reopened = await openFormFor(jobUrl);
  await expect(reopened.getByLabel('Company')).toHaveValue('Wingtip Labs');
  await expect(reopened.getByLabel('Contact')).toHaveValue('Sam, recruiter');
  await expect(reopened.getByText('Restored your unsaved edits.')).toBeVisible();

  // Start over returns to the prefilled values and drops the draft.
  await reopened.getByRole('button', { name: 'Start over' }).click();
  await expect(reopened.getByLabel('Company')).toHaveValue('Wingtip');
  await expect.poll(readDraft).toBeNull();

  // Closing on purpose (Cancel) discards the draft too.
  await reopened.getByLabel('Company').fill('Typo Inc');
  await expect.poll(readDraft).toBe('Typo Inc');
  await reopened.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(readDraft).toBeNull();
});

test('job-site circle opens the form in an in-page panel and saves', async () => {
  const before = mock.created.length;
  const page = await context.newPage();
  await page.goto(`${E2E_BASE}/job?id=circle`);

  const bubble = page.locator('tachion-root .bubble');
  await expect(bubble).toBeVisible();
  await bubble.click();

  // The panel is an iframe of form.html inside the page; it reads the posting through the circle's script.
  const panel = page.frameLocator('tachion-root iframe');
  await expect(panel.getByLabel('Company')).toHaveValue('Wingtip');
  await expect(bubble).toBeHidden();

  // Clicking the page does not close the panel (unlike the toolbar popup).
  await page.locator('h1').click();
  await expect(panel.getByLabel('Company')).toBeVisible();

  await panel.getByLabel('Contact').fill('Panel test');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(mock.created).toHaveLength(before + 1);
  expect(mock.created.at(-1)!.properties['Link']).toEqual({ url: `${E2E_BASE}/job?id=circle` });

  // The X closes the panel; the circle comes back as a check mark for this posting.
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('tachion-root iframe')).toHaveCount(0);
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveClass(/logged/);

  // Hover × hides the circle on this page.
  await bubble.hover();
  await page.locator('tachion-root .dismiss').click();
  await expect(bubble).toBeHidden();
  await page.close();
});

test('the circle stays off pages that are not job sites', async () => {
  const page = await context.newPage();
  await page.goto(`${E2E_BASE}/not-a-job`);
  await page.waitForTimeout(500);
  await expect(page.locator('tachion-root')).toHaveCount(0);
  await page.close();
});

test.describe('posting embedded on a company page', () => {
  const COMPANY = `http://localhost:${E2E_PORT}/company`;

  test('toolbar form reads the embedded posting: Link = posting, Website = company site', async () => {
    const saved = mock.created.length;
    const form = await openFormFor(`${COMPANY}?job=embedded`);
    await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Wingtip');
    await expect(form.locator('.chip', { hasText: 'IT Specialist' })).toBeVisible();
    await expect(form.locator('.link-line')).toHaveText(`${E2E_BASE}/job?id=embedded&embed=js`);
    await expect(form.getByLabel('Website')).toHaveValue('localhost');

    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
    expect(mock.created).toHaveLength(saved + 1);
    const props = mock.created.at(-1)!.properties;
    expect(props['Link']).toEqual({ url: `${E2E_BASE}/job?id=embedded&embed=js` });
    expect(props['Website']).toEqual({
      rich_text: [{ type: 'text', text: { content: 'localhost' } }],
    });
    await form.close();

    // Opening the posting directly finds the row logged from the company page.
    const direct = await openFormFor(`${E2E_BASE}/job?id=embedded&embed=js`);
    await expect(direct.getByRole('alert')).toContainText('Already logged');
    await direct.close();
  });

  test('the circle appears inside the embed, in view, and its panel saves', async () => {
    const saved = mock.created.length;
    const page = await context.newPage();
    await page.setViewportSize({ width: 1200, height: 700 });
    await page.goto(`${COMPANY}?job=embedded-circle`);
    const embed = page.frameLocator('#ashby_embed_iframe');
    const bubble = embed.locator('tachion-root .bubble');

    // The embed starts below the fold, so the circle waits.
    await expect(embed.locator('h1')).toHaveText('IT Specialist');
    await expect(bubble).toBeHidden();
    // Nothing is added to the company page itself.
    await expect(page.locator('tachion-root')).toHaveCount(0);

    // Scroll into the middle of the 1600px embed: the circle sits at the bottom right of the screen.
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect(bubble).toBeVisible();
    await expect
      .poll(async () => {
        const box = await bubble.boundingBox();
        return box && box.y >= 600 && box.y + box.height <= 700 && box.x + box.width > 1100;
      })
      .toBe(true);

    await bubble.click();
    const panelFrame = embed.locator('tachion-root .panel');
    await expect(panelFrame).toBeVisible();
    const box = (await panelFrame.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(700);

    const panel = embed.frameLocator('tachion-root iframe');
    await expect(panel.getByLabel('Company', { exact: true })).toHaveValue('Wingtip');
    await panel.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(panel.getByRole('heading', { name: /today/ })).toBeVisible();
    expect(mock.created).toHaveLength(saved + 1);
    expect(mock.created.at(-1)!.properties['Link']).toEqual({
      url: `${E2E_BASE}/job?id=embedded-circle&embed=js`,
    });
    await panel.getByRole('button', { name: 'Close' }).click();
    await expect(bubble).toHaveClass(/logged/);
    await page.close();
  });
});

test('Base follows the role until the user picks one', async () => {
  const form = await openFormFor(`${E2E_BASE}/job-plain?id=base-follows`);
  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  const base = form.getByLabel('Resume');
  await expect(base).not.toHaveValue('DATA');

  await roles.fill('Data Analyst');
  await roles.press('Enter');
  await expect(base).toHaveValue('DATA');

  // Once the user chooses a Base, later role changes leave it alone.
  await base.selectOption('ADMIN');
  await roles.fill('Help Desk Technician');
  await roles.press('Enter');
  await expect(form.locator('.chip', { hasText: 'Help Desk Technician' })).toBeVisible();
  await expect(base).toHaveValue('ADMIN');
  await form.close();
});

test.describe('Claude suggestions', () => {
  const SUGGESTION = {
    company: 'Contoso',
    role: 'Product Manager',
    city: 'Seattle',
    work_type: 'Remote',
    salary_yearly: 120000,
    base: 'PRODUCT',
    notes: 'Pay: $120,000 - $140,000 per year\nBenefits: medical, 401(k)',
  };
  const fieldOf = (form: Page, label: string) =>
    form.locator('.field').filter({ has: form.getByLabel(label, { exact: true }) });

  test.beforeAll(() => setSettings({ anthropicKey: 'test-key', claudeAuto: true }));
  test.afterAll(() => setSettings());

  test('auto-fill marks what Claude filled, editing a field drops its tag, nothing is saved', async () => {
    const saved = mock.created.length;
    const asked = mock.claudeRequests.length;
    mock.claude = { status: 200, output: SUGGESTION };
    const form = await openFormFor(`${E2E_BASE}/job-plain?id=claude`);

    await expect(form.getByRole('status')).toContainText(
      'Claude filled Company, Role, City, Work type, Resume, Notes',
    );
    await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Contoso');
    await expect(form.locator('.chip', { hasText: 'Product Manager' })).toBeVisible();
    await expect(form.locator('.chip', { hasText: 'Seattle' })).toBeVisible();
    await expect(form.getByRole('radio', { name: 'Remote' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // Salary came from the page text before Claude answered, so Claude left it alone.
    await expect(form.getByLabel('Salary')).toHaveValue('$120,000');
    await expect(fieldOf(form, 'Salary').getByLabel('Filled by Claude')).toHaveCount(0);
    await expect(form.getByLabel('Resume')).toHaveValue('PRODUCT');
    // Claude's notes replace the pay line prefilled from the page (untouched by the user).
    await expect(form.getByLabel('Notes')).toHaveValue(/Benefits: medical/);
    await expect(form.getByLabel('Filled by Claude')).toHaveCount(6);
    await expect(fieldOf(form, 'Company').getByLabel('Filled by Claude')).toBeVisible();

    // The request went to the mock with the key and the page text; the result is review-only.
    expect(mock.claudeRequests).toHaveLength(asked + 1);
    const req = mock.claudeRequests.at(-1)!;
    expect(req.apiKey).toBe('test-key');
    expect(JSON.stringify(req.body.messages)).toContain('Contoso is hiring a Product Manager');
    expect(mock.created).toHaveLength(saved);

    // Editing a field means the user owns it now: its tag goes, the others stay.
    await form.getByLabel('Company', { exact: true }).fill('Contoso Ltd');
    await expect(fieldOf(form, 'Company').getByLabel('Filled by Claude')).toHaveCount(0);
    await expect(form.getByLabel('Filled by Claude')).toHaveCount(5);
    await form.getByLabel('Resume').selectOption('DATA');
    await expect(fieldOf(form, 'Resume').getByLabel('Filled by Claude')).toHaveCount(0);
    await expect(form.getByLabel('Filled by Claude')).toHaveCount(4);
    await form.close();
  });

  test('never overwrites what is on the form or what the user types while Claude reads', async () => {
    mock.claude = { status: 200, output: SUGGESTION, delayMs: 1500 };
    // This page prefills Wingtip / IT Specialist / Austin / 70000 from JSON-LD.
    const form = await openFormFor(`${E2E_BASE}/job?id=claude-typed`);
    await expect(form.getByRole('button', { name: 'Reading…' })).toBeVisible();

    await form.getByLabel('Notes').fill('My own notes');
    await form.getByRole('radio', { name: 'Hybrid' }).click();
    await form.getByLabel('Resume').selectOption('DATA');

    await expect(form.getByRole('status')).toHaveText('Claude didn’t find anything to add.');
    await expect(form.getByLabel('Company', { exact: true })).toHaveValue('Wingtip');
    await expect(form.locator('.chip')).toContainText(['IT Specialist', 'Austin']);
    await expect(form.getByLabel('Salary')).toHaveValue('$70,000');
    await expect(form.getByLabel('Notes')).toHaveValue('My own notes');
    await expect(form.getByRole('radio', { name: 'Hybrid' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(form.getByLabel('Resume')).toHaveValue('DATA');
    await expect(form.getByLabel('Filled by Claude')).toHaveCount(0);
    await form.close();
  });

  test('an answer that arrives after Save changes nothing', async () => {
    mock.claude = { status: 200, output: SUGGESTION, delayMs: 2500 };
    const link = `${E2E_BASE}/job-plain?id=claude-late`;
    const form = await openFormFor(link);
    await form.getByLabel('Company', { exact: true }).fill('Contoso Ltd');
    const saved = mock.created.length;
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
    await form.waitForTimeout(2800);
    expect(mock.created).toHaveLength(saved + 1);
    await expect(form.getByText('Product Manager')).toHaveCount(0);
    // And no draft of a job that is already saved.
    const drafts = await form.evaluate(() => chrome.storage.local.get(null));
    expect(JSON.stringify(drafts)).not.toContain('claude-late');
    await form.close();
  });

  test('a rejected API key shows the key error and leaves the form usable', async () => {
    mock.claude = { status: 401 };
    const form = await openFormFor(`${E2E_BASE}/job-plain?id=claude-401`);
    await expect(form.getByRole('status')).toHaveText(
      'Anthropic rejected the API key. Check it on the options page.',
    );
    await expect(form.getByRole('button', { name: 'Fill with Claude' })).toBeEnabled();
    await expect(form.getByLabel('Company', { exact: true })).toHaveValue('');
    await expect(form.getByLabel('Filled by Claude')).toHaveCount(0);
    await form.close();
  });
});

// Types for the service-worker callbacks above (they run in the extension, not in Node).
declare const chrome: {
  storage: {
    local: {
      set: (items: Record<string, unknown>) => Promise<void>;
      get: (key: null) => Promise<Record<string, unknown>>;
    };
    session: { get: (key: string) => Promise<Record<string, unknown>> };
  };
  tabs: { query: (q: { url: string }) => Promise<{ id?: number }[]> };
};
