import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DOWNLOAD_NAME,
  draftCase,
  parseCapture,
  parsePage,
  parseWarnings,
  pickSet,
  siteFor,
  STORED_NAME,
  storedName,
  type Capture,
} from './eval/capture';
import type { LocalCase } from './eval/cases';

const root = join(__dirname, '..');
const html = `<html><head><title>Data Analyst at Acme</title>
<script type="application/ld+json">{"@type":"JobPosting","title":"Data Analyst","hiringOrganization":{"name":"Acme"}}</script>
<script>globalThis.PWNED = true</script></head>
<body><h1>Data Analyst</h1><img src="https://evil.example/x" onerror="globalThis.PWNED = true">
<noscript><p>Location: Remote</p></noscript><p>Build dashboards.</p></body></html>`;
const capture = (over: Partial<Capture> = {}): Capture => ({
  format: 'tachion-capture',
  version: 1,
  url: 'https://jobs.lever.co/acme/1?utm_source=x',
  framed: false,
  capturedAt: '2026-12-31T10:20:30.000Z',
  check: { h1: 'Data Analyst', jsonLd: 1 },
  html,
  text: 'Data Analyst\nBuild dashboards.',
  ...over,
});

describe('scripts/capture-page.js', () => {
  const code = readFileSync(join(root, 'scripts/capture-page.js'), 'utf8');
  afterEach(() => vi.restoreAllMocks());

  it('downloads one file the import accepts, with JSON-LD and visible text kept', async () => {
    document.head.innerHTML = '<script type="application/ld+json">{"@type":"JobPosting"}</script>';
    document.body.innerHTML = '<h1>Data  Analyst</h1><p>Build dashboards.</p>';
    let blob: Blob | undefined;
    let name = '';
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob;
      return 'blob:x';
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });
    vi.useFakeTimers();
    const said = (0, eval)(code) as string;
    vi.useRealTimers();

    expect(name).toMatch(DOWNLOAD_NAME);
    expect(said).toContain(`Saved ${name}`);
    const raw = JSON.parse(await blob!.text()) as Record<string, unknown>;
    expect(raw.html).toContain('{"@type":"JobPosting"}');
    expect(raw.check).toEqual({ h1: 'Data Analyst', jsonLd: 1 });
    // The test page is about:blank or localhost; only the address needs replacing.
    const c = parseCapture(JSON.stringify({ ...raw, url: 'https://jobs.lever.co/acme/1' }));
    expect(c.text).toContain('Build dashboards.');
  });

  it('has no way to send anything', () => {
    expect(code).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|EventSource|import\(/);
  });
});

describe('parseCapture', () => {
  it('accepts a capture and drops unknown keys', () => {
    expect(parseCapture(JSON.stringify({ ...capture(), extra: 1 }))).toEqual(capture());
  });

  it.each([
    ['broken JSON', '{'],
    ['null', 'null'],
    ['another file', '{"a":1}'],
    ['another version', JSON.stringify({ ...capture(), version: 2 })],
    ['a file: address', JSON.stringify(capture({ url: 'file:///etc/passwd' }))],
    ['a password in the address', JSON.stringify(capture({ url: 'https://a:b@x.example/' }))],
    ['no HTML', JSON.stringify(capture({ html: 'hello' }))],
    ['no text', JSON.stringify(capture({ text: ' ' }))],
    ['a bad date', JSON.stringify(capture({ capturedAt: '../../x' }))],
  ])('rejects %s', (_name, raw) => {
    expect(() => parseCapture(raw)).toThrow();
  });
});

describe('reading a capture', () => {
  it('never runs the page’s scripts or loads its files', async () => {
    const request = vi.spyOn(globalThis, 'fetch');
    parsePage(html);
    await new Promise((r) => setTimeout(r, 20));
    expect((globalThis as { PWNED?: boolean }).PWNED).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
    request.mockRestore();
  });

  it('treats noscript as text, like a browser with scripts on', () => {
    expect(parsePage(html).querySelector('noscript p')).toBeNull();
  });

  it('warns when the page parses differently, or the frame is not one Tachion reads', () => {
    const doc = parsePage(html);
    expect(parseWarnings(capture(), doc)).toEqual([]);
    expect(parseWarnings(capture({ check: { h1: 'Other', jsonLd: 2 } }), doc)).toHaveLength(2);
    expect(
      parseWarnings(capture({ framed: true, url: 'https://jobs.acme.example/1' }), doc),
    ).toHaveLength(1);
  });

  it('drafts an unconfirmed case and marks what the reader missed with "?", not null', () => {
    const c = draftCase('x.json', capture(), parsePage(html), {}, []);
    expect(c).toMatchObject({
      confirmed: false,
      site: 'Ashby or Lever',
      set: 'tune',
      traits: ['no pay'],
      expected: {
        company: 'Acme',
        role: 'Data Analyst',
        city: '?',
        workType: '?',
        salary: '?',
        base: 'DATA',
      },
    });
  });
});

describe('names, sites and halves', () => {
  it('names the stored file from the address and date', () => {
    expect(storedName(capture())).toBe('jobs.lever.co-20261231-102030.json');
    expect(storedName(capture())).toMatch(STORED_NAME);
    expect(DOWNLOAD_NAME.test('tachion-capture-x.example-1 (1).json')).toBe(true);
    expect(DOWNLOAD_NAME.test('../tachion-capture-x.json')).toBe(false);
  });

  it('sorts postings by site; a framed one counts as a company page', () => {
    const at = (url: string, framed = false) => siteFor({ url, framed });
    expect(at('https://www.linkedin.com/jobs/view/1')).toBe('LinkedIn');
    expect(at('https://acme.wd5.myworkdayjobs.com/x')).toBe('Workday');
    expect(at('https://notlinkedin.com/')).toBe('Company page');
    expect(at('https://job-boards.greenhouse.io/embed/job_app?token=1', true)).toBe('Company page');
  });

  it('ends at 10 and 10 over the planned mix', () => {
    const cases: Pick<LocalCase, 'site' | 'set'>[] = [];
    const add = (site: LocalCase['site'], n: number) => {
      for (let i = 0; i < n; i++) cases.push({ site, set: pickSet(site, cases) });
    };
    add('LinkedIn', 4);
    add('Greenhouse', 3);
    add('Workday', 3);
    add('Ashby or Lever', 4);
    add('Indeed', 2);
    add('Company page', 4);
    expect(cases.filter((c) => c.set === 'held')).toHaveLength(10);
    expect(cases.filter((c) => c.site === 'LinkedIn' && c.set === 'held')).toHaveLength(2);
  });
});

describe('npm run eval:import', () => {
  let dir = '';
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'tachion-eval-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const file = (name: string, content: string) => {
    writeFileSync(join(dir, name), content);
    return join(dir, name);
  };
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(root, 'scripts/import-captures.ts'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, TACHION_EVAL_DIR: dir },
    });
  const cases = () =>
    JSON.parse(readFileSync(join(dir, 'cases.local.json'), 'utf8')) as LocalCase[];

  it('stores good files, rejects bad ones, and keeps answers already typed', () => {
    const good = file('tachion-capture-jobs.lever.co-1.json', JSON.stringify(capture()));
    const bad = file('tachion-capture-bad.json', '{"a":1}');
    const first = run(good, bad);
    expect(first.stdout).toContain('added  jobs.lever.co-20261231-102030.json');
    expect(first.stdout).toContain('rejected tachion-capture-bad.json: not a Tachion capture');
    expect(first.status).toBe(1);
    expect(readdirSync(join(dir, 'real'))).toEqual(['jobs.lever.co-20261231-102030.json']);
    expect(cases()).toMatchObject([{ confirmed: false, set: 'tune' }]);

    // The same posting again: left alone unless asked, and a replacement needs checking again.
    const typed = [{ ...cases()[0]!, confirmed: true, set: 'held' }];
    file('cases.local.json', JSON.stringify(typed));
    const again = file(
      'tachion-capture-again.json',
      JSON.stringify(capture({ capturedAt: '2026-12-31T11:00:00.000Z' })),
    );
    expect(run(again).stdout).toContain('already in the test');
    expect(cases()).toEqual(typed);
    expect(run('--replace', again).stdout).toContain('replaced');
    expect(cases()).toMatchObject([{ confirmed: false, set: 'held' }]);
    expect(readdirSync(join(dir, 'real'))).toEqual(['jobs.lever.co-20261231-110000.json']);

    // A broken answers file is never overwritten.
    file('cases.local.json', '[{,]');
    expect(run(good).status).toBe(1);
    expect(readFileSync(join(dir, 'cases.local.json'), 'utf8')).toBe('[{,]');
    expect(existsSync(join(dir, 'real'))).toBe(true);
  }, 60_000);
});
