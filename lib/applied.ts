import type { ExtractedJob } from './extract';
import { normalizeLink } from './url';

/**
 * "Notice when you've applied": which pages are postings and which confirm an application.
 * Signals and sources: docs/superpowers/specs/2026-12-31-applied-detection-design.md.
 * Page wording is never a signal; "My applications" lists and postings contain it too.
 */
export type AppliedSite = 'greenhouse' | 'lever' | 'ashby';

/** Sites with the silent logging switch (options). */
export const SILENT_SITES: { site: AppliedSite; name: string }[] = [
  { site: 'greenhouse', name: 'Greenhouse' },
  { site: 'lever', name: 'Lever' },
];

export interface AppliedPage {
  site: AppliedSite;
  /** Same for a posting, its application form and its confirmation, e.g. `lever:<id>`. */
  key: string;
  /** `form`: a separate application page that says less than the posting (Lever's /apply). */
  stage: 'posting' | 'form' | 'confirmation';
}

/** The e2e build serves /job-greenhouse/…, /job-lever/… and /job-ashby/… from the mock server. */
const E2E_BASE = (import.meta as { env?: Record<string, string | undefined> }).env?.WXT_NOTION_BASE;
const E2E_HOSTS: Record<string, string> = {
  'job-greenhouse': 'job-boards.greenhouse.io',
  'job-lever': 'jobs.lever.co',
  'job-ashby': 'jobs.ashbyhq.com',
};

function siteUrl(href: string): URL | null {
  try {
    const url = new URL(href);
    if (E2E_BASE && url.origin === E2E_BASE) {
      const [, first = '', ...rest] = url.pathname.split('/');
      const host = E2E_HOSTS[first];
      return host ? new URL(`https://${host}/${rest.join('/')}${url.search}`) : null;
    }
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

const ID = '([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})';
const LEVER = new RegExp(`^/[^/]+/${ID}(?:/(apply|thanks))?/?$`, 'i');
const ASHBY = new RegExp(`^/[^/]+/${ID}(?:/application)?/?$`, 'i');

/** The single posting this address belongs to on a supported site, else null. */
export function appliedPageOf(href: string): AppliedPage | null {
  const url = siteUrl(href);
  if (!url) return null;
  switch (url.hostname) {
    case 'job-boards.greenhouse.io':
    case 'boards.greenhouse.io': {
      const page = url.pathname.match(/^\/[^/]+\/jobs\/(\d+)(\/confirmation)?\/?$/);
      const embed = url.pathname.match(/^\/embed\/job_app(\/confirmation)?\/?$/);
      const id = page?.[1] ?? (embed && url.searchParams.get('token')?.match(/^\d+$/)?.[0]);
      if (!id) return null;
      const done = page ? page[2] : embed?.[1];
      return {
        site: 'greenhouse',
        key: `greenhouse:${id}`,
        stage: done ? 'confirmation' : 'posting',
      };
    }
    case 'jobs.lever.co': {
      const m = url.pathname.match(LEVER);
      if (!m) return null;
      const end = m[2]?.toLowerCase();
      return {
        site: 'lever',
        key: `lever:${m[1]!.toLowerCase()}`,
        stage: end === 'thanks' ? 'confirmation' : end === 'apply' ? 'form' : 'posting',
      };
    }
    case 'jobs.ashbyhq.com': {
      const m = url.pathname.match(ASHBY);
      return m ? { site: 'ashby', key: `ashby:${m[1]!.toLowerCase()}`, stage: 'posting' } : null;
    }
    default:
      return null;
  }
}

const DONE: Record<AppliedSite, string> = {
  greenhouse: '.confirmation, #application_confirmation',
  lever: '[data-qa="msg-submit-success"]',
  ashby: '.ashby-application-form-success-container',
};

/** True when the page confirms a sent application. Ashby has no confirmation address. */
export function isConfirmed(page: AppliedPage, doc: Document): boolean {
  if (page.site !== 'ashby' && page.stage !== 'confirmation') return false;
  return doc.querySelector(DONE[page.site]) !== null;
}

function withPath(link: string, change: (path: string) => string): string {
  const url = new URL(link);
  url.pathname = change(url.pathname);
  return url.toString();
}

/** The posting's own address, without the /apply, /application or confirmation ending. */
export function postingLink(href: string): string {
  const page = appliedPageOf(href);
  const link = normalizeLink(href);
  if (!page) return link;
  return withPath(link, (p) => p.replace(/\/(apply|thanks|application|confirmation)?\/?$/i, ''));
}

/** Other addresses the same posting may have been logged under, itself included. */
export function linkVariants(link: string): string[] {
  const site = appliedPageOf(link)?.site;
  if (site === 'lever') return [link, withPath(link, (p) => `${p}/apply`)];
  if (site === 'ashby') return [link, withPath(link, (p) => `${p}/application`)];
  if (site === 'greenhouse')
    return [
      ...new Set([
        link,
        link.replace('//boards.', '//job-boards.'),
        link.replace('//job-boards.', '//boards.'),
      ]),
    ];
  return [link];
}

/** What was read on a posting, kept in session storage until its confirmation shows up. */
export interface Visit {
  tabId: number;
  key: string;
  url: string;
  /** Company page around an embedded posting. */
  pageUrl?: string;
  stage: 'posting' | 'form';
  job: ExtractedJob;
  at: number;
}

export const VISIT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_VISITS = 50;

export function findVisit(
  visits: Visit[],
  tabId: number,
  key: string,
  now: number,
): Visit | undefined {
  return visits.find((v) => v.tabId === tabId && v.key === key && now - v.at < VISIT_TTL_MS);
}

/** Fields from `first`, gaps filled from `second`. */
function fillGaps(first: ExtractedJob, second: ExtractedJob): ExtractedJob {
  const has = Object.fromEntries(Object.entries(first).filter(([, v]) => v !== undefined));
  return { ...second, ...has, via: [...new Set([...first.via, ...second.via])] };
}

/**
 * Adds a visit. Reading the posting again replaces what was there (an earlier read may have
 * caught a half-loaded page); a separate application form only fills gaps.
 */
export function putVisit(visits: Visit[], visit: Visit, now: number): Visit[] {
  const old = findVisit(visits, visit.tabId, visit.key, now);
  const next =
    old && old.stage === 'posting' && visit.stage === 'form'
      ? { ...old, job: fillGaps(old.job, visit.job), at: visit.at }
      : visit;
  return [
    next,
    ...visits.filter(
      (v) => now - v.at < VISIT_TTL_MS && !(v.tabId === visit.tabId && v.key === visit.key),
    ),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_VISITS);
}

const VIA: ExtractedJob['via'] = ['jsonld', 'dom', 'body', 'meta', 'title', 'text'];

/** Job details from a content script: known fields of the right type, text capped. */
export function cleanJob(raw: unknown): ExtractedJob {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: ExtractedJob = {
    via: Array.isArray(r.via) ? VIA.filter((v) => (r.via as unknown[]).includes(v)) : [],
  };
  const text = (v: unknown, max: number) =>
    typeof v === 'string' && (v.trim() || v === '') ? v.slice(0, max) : undefined;
  for (const key of ['company', 'role', 'city', 'website', 'agency'] as const) {
    const v = text(r[key], 300);
    if (v !== undefined) out[key] = v;
  }
  const notes = text(r.notes, 4000);
  if (notes) out.notes = notes;
  if (r.workType === 'Hybrid' || r.workType === 'Remote' || r.workType === 'On-site')
    out.workType = r.workType;
  if (typeof r.salary === 'number' && Number.isFinite(r.salary) && r.salary > 0)
    out.salary = r.salary;
  if (Array.isArray(r.locationHints)) {
    const hints = r.locationHints.filter((h): h is string => typeof h === 'string');
    out.locationHints = hints.slice(0, 12).map((h) => h.slice(0, 200));
  }
  return out;
}

/** What the page should show after a detected application. */
export type AppliedView =
  | { kind: 'none' }
  | { kind: 'ask'; company: string; role: string; error?: string }
  /** Can't be saved from the card; `reason` says why. */
  | { kind: 'form'; company: string; role: string; reason: string }
  | { kind: 'already'; company: string; role: string; date?: string }
  | { kind: 'saved'; company: string; role: string }
  | { kind: 'logged'; company: string; role: string; error?: string }
  | { kind: 'undone'; company: string; role: string };

/**
 * Messages from the content script. They name only the page they come from (`href`); what is
 * saved or undone is looked up by the background, never taken from the message.
 */
export type AppliedRequest =
  | { type: 'appliedVisit'; href: string; job: ExtractedJob }
  /** `back`: the page was reached with the browser's Back or Forward button. */
  | { type: 'appliedDetected'; href: string; back?: boolean }
  | { type: 'appliedSave'; href: string }
  | { type: 'appliedDismiss'; href: string }
  | { type: 'appliedUndo'; href: string }
  /** Opens the row in Notion. */
  | { type: 'appliedOpen'; href: string };

export interface AppliedResponses {
  appliedVisit: null;
  appliedDetected: AppliedView;
  appliedSave: AppliedView;
  appliedDismiss: null;
  appliedUndo: AppliedView;
  appliedOpen: null;
}

const APPLIED_TYPES: AppliedRequest['type'][] = [
  'appliedVisit',
  'appliedDetected',
  'appliedSave',
  'appliedDismiss',
  'appliedUndo',
  'appliedOpen',
];

export function isAppliedRequest(msg: { type: string }): msg is AppliedRequest {
  return (APPLIED_TYPES as string[]).includes(msg.type);
}
