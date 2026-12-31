/**
 * Captured postings (scripts/capture-page.js): checking the file, reading it back into a
 * document, and drafting an answer. Shared by the import script and the eval; no file access.
 * Captures are untrusted: they are only ever parsed, never run (tests/eval-capture.test.ts).
 */
import { baseFromTitle } from '@/lib/base';
import { extractFromDocument } from '@/lib/extract';
import { parseSalary } from '@/lib/map';
import { isEmbeddedPosting } from '@/lib/sites';
import { normalizeLink } from '@/lib/url';
import { BASE_OPTIONS, UNCHECKED, type LocalCase, type Site } from './cases';
import { formValues, type EvalOptions } from './reader';

export const MAX_BYTES = 30 * 1024 * 1024;
/** What the snippet names its files, plus the " (1)" a browser adds to a repeat. */
export const DOWNLOAD_NAME = /^tachion-capture-[a-z0-9.-]+(?: ?\(\d+\))?\.json$/;
/** What the import names them. */
export const STORED_NAME = /^[a-z0-9][a-z0-9.-]*\.json$/;

export interface Capture {
  format: 'tachion-capture';
  version: 1;
  url: string;
  /** Captured inside an iframe. */
  framed: boolean;
  capturedAt: string;
  check?: { h1: string; jsonLd: number };
  html: string;
  /** Rendered innerText, which is what the extension sends to Claude. */
  text: string;
}

/** Reads a capture file, or throws saying what is wrong. Unknown keys are dropped. */
export function parseCapture(raw: string): Capture {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error('not valid JSON');
  }
  if (!v || typeof v !== 'object' || v.format !== 'tachion-capture')
    throw new Error('not a Tachion capture');
  if (v.version !== 1) throw new Error('made by a different version of the capture snippet');
  if (typeof v.url !== 'string' || !URL.canParse(v.url)) throw new Error('no page address');
  const url = new URL(v.url);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw new Error('the page address must be a plain http(s) link');
  if (typeof v.html !== 'string' || !/<html[\s>]/i.test(v.html)) throw new Error('no page HTML');
  if (typeof v.text !== 'string' || !v.text.trim()) throw new Error('no page text');
  if (typeof v.capturedAt !== 'string' || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v.capturedAt))
    throw new Error('no capture date');
  if (Number.isNaN(Date.parse(v.capturedAt))) throw new Error('no capture date');
  const check = v.check as Record<string, unknown> | undefined;
  return {
    format: 'tachion-capture',
    version: 1,
    url: v.url,
    framed: v.framed === true,
    capturedAt: v.capturedAt,
    ...(check && typeof check.h1 === 'string' && typeof check.jsonLd === 'number'
      ? { check: { h1: check.h1, jsonLd: check.jsonLd } }
      : {}),
    html: v.html,
    text: v.text,
  };
}

/** File name built from the checked address and date, never from the downloaded file's name. */
export function storedName(c: Capture): string {
  const host = new URL(c.url).hostname
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/^[.-]+/, '');
  const stamp = new Date(c.capturedAt).toISOString().slice(0, 19).replace(/[-:]/g, '');
  return `${host || 'page'}-${stamp.replace('T', '-')}.json`;
}

type Parser = { parseFromString(html: string, type: 'text/html'): Document };

/**
 * The page as the extension's reader would see it. With scripts on, a browser keeps <noscript>
 * content as plain text; a parser without scripts turns it into elements, so put it back.
 */
export function parsePage(html: string, parser: Parser = new DOMParser()): Document {
  const doc = parser.parseFromString(html, 'text/html');
  for (const n of doc.querySelectorAll('noscript')) n.textContent = n.innerHTML;
  return doc;
}

/** Differences between the page in the browser and as parsed here, which would skew the score. */
export function parseWarnings(c: Capture, doc: Document): string[] {
  const out: string[] = [];
  if (c.framed && !isEmbeddedPosting(c.url))
    out.push(
      'captured inside a frame Tachion doesn’t read; the extension would read the page around it',
    );
  if (!c.check) return out;
  const h1 = (doc.querySelector('h1')?.textContent ?? '').replace(/\s+/g, ' ').trim();
  if (h1 !== c.check.h1) out.push('the main heading reads differently than in the browser');
  if (doc.querySelectorAll('script[type="application/ld+json"]').length !== c.check.jsonLd)
    out.push('the job data blocks (JSON-LD) differ from the browser');
  return out;
}

export function siteFor(c: Pick<Capture, 'url' | 'framed'>): Site {
  if (c.framed) return 'Company page';
  const host = new URL(c.url).hostname.toLowerCase();
  const on = (d: string) => host === d || host.endsWith(`.${d}`);
  if (on('linkedin.com')) return 'LinkedIn';
  if (on('indeed.com')) return 'Indeed';
  if (on('greenhouse.io')) return 'Greenhouse';
  if (on('myworkdayjobs.com')) return 'Workday';
  if (on('ashbyhq.com') || on('lever.co')) return 'Ashby or Lever';
  return 'Company page';
}

/** Keeps the halves equal, first within the same kind of site and then overall. */
export function pickSet(site: Site, cases: Pick<LocalCase, 'site' | 'set'>[]): 'tune' | 'held' {
  const count = (set: string, list: typeof cases) => list.filter((c) => c.set === set).length;
  const same = cases.filter((c) => c.site === site);
  const lead =
    count('tune', same) - count('held', same) || count('tune', cases) - count('held', cases);
  return lead > 0 ? 'held' : 'tune';
}

/**
 * A new, unconfirmed case. The built-in reader's values are a starting point only. Where it
 * found nothing the draft says "?", not null: null would read as "not on the page" and score
 * the reader's own miss as right. "?" has to be replaced before the case can be confirmed.
 */
export function draftCase(
  file: string,
  c: Capture,
  doc: Document,
  options: EvalOptions,
  cases: Pick<LocalCase, 'site' | 'set'>[],
): LocalCase {
  const job = extractFromDocument(doc, c.url);
  const v = formValues(job, c.url, options);
  const site = siteFor(c);
  const traits: LocalCase['traits'] = [];
  if (/^Pay: .*\/hour/m.test(v.notes)) traits.push('hourly');
  if (v.workType.trim() === 'Remote') traits.push('remote');
  if (!/^Pay: /m.test(v.notes) && !v.salary) traits.push('no pay');
  if (job.agency !== undefined) traits.push('agency');
  return {
    confirmed: false,
    capture: file,
    url: c.url,
    site,
    set: pickSet(site, cases),
    traits,
    expected: {
      company: v.company || UNCHECKED,
      role: v.roles[0]?.trim() || UNCHECKED,
      city: v.cities[0]?.trim() || UNCHECKED,
      workType: v.workType.trim() || UNCHECKED,
      salary: parseSalary(v.salary) ?? UNCHECKED,
      // Only a title rule counts as a draft; the last-used fallback says nothing about the page.
      base: baseFromTitle(v.roles, options.bases ?? BASE_OPTIONS) ?? UNCHECKED,
    },
    causes: {},
  };
}

/** Same posting, whatever tracking the address carries. */
export const samePosting = (a: string, b: string) => normalizeLink(a) === normalizeLink(b);
