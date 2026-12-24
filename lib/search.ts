import { browser } from 'wxt/browser';
import { isRegion } from './regions';

/** Applicant systems with public postings that Google indexes, as `site:` targets. */
export const SEARCH_SITES = [
  { name: 'Greenhouse', site: 'greenhouse.io' },
  { name: 'Lever', site: 'jobs.lever.co' },
  { name: 'Ashby', site: 'jobs.ashbyhq.com' },
  { name: 'Workday', site: 'myworkdayjobs.com' },
  { name: 'Workable', site: 'apply.workable.com' },
  { name: 'SmartRecruiters', site: 'jobs.smartrecruiters.com' },
  { name: 'iCIMS', site: 'icims.com' },
  { name: 'Rippling', site: 'ats.rippling.com' },
] as const;

/** Google's `tbs` values for "Past 24 hours / week / month" (by when Google found the page). */
export const POSTED = [
  { label: 'Any time', value: '' },
  { label: '24 hours', value: 'qdr:d' },
  { label: 'Week', value: 'qdr:w' },
  { label: 'Month', value: 'qdr:m' },
] as const;

export interface JobSearch {
  /** Comma-separated, as typed. */
  positions: string;
  locations: string;
  /** Extra terms; one starting with "-" is excluded. */
  keywords: string;
  remote: boolean;
  /** Names from SEARCH_SITES. */
  sites: string[];
  posted: string;
}

export const DEFAULT_SEARCH: JobSearch = {
  positions: '',
  locations: '',
  keywords: '',
  remote: false,
  sites: ['Greenhouse', 'Lever', 'Ashby', 'Workday'],
  posted: 'qdr:w',
};

export interface GoogleSearch {
  sites: string[];
  query: string;
  url: string;
}

/** Google ignores everything after this many words. */
export const MAX_WORDS = 32;

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Splits on commas and semicolons; drops quotes (added back by `quote`), blanks and repeats. */
function terms(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[,;\n]/)
    .map((t) => t.replace(/["“”]/g, '').replace(/\s+/g, ' ').trim())
    .filter((t) => {
      const key = t.toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const quote = (t: string) => `"${t}"`;
const anyOf = (list: string[]) => (list.length > 1 ? `(${list.join(' OR ')})` : (list[0] ?? ''));

/** "Los Angeles, CA" is one place: a state or country right after a city would match all of it. */
function places(text: string): string[] {
  const all = terms(text);
  return all.filter((t, i) => i === 0 || !isRegion(t) || isRegion(all[i - 1]!));
}

/**
 * The Google searches for this form: job sites, titles, places and keywords, each an OR group.
 * Usually one; sites are spread over several when a single query would pass Google's word limit.
 * Empty until there is a position and a site.
 */
export function buildSearches(s: JobSearch): GoogleSearch[] {
  const positions = terms(s.positions);
  const sites = SEARCH_SITES.filter((x) => s.sites.includes(x.name));
  if (!positions.length || !sites.length) return [];

  const where = places(s.locations);
  if (s.remote && !where.some((w) => w.toLowerCase() === 'remote')) where.push('remote');
  const keywords = terms(s.keywords);
  const without = keywords
    .filter((k) => k.startsWith('-'))
    .map((k) => k.replace(/^-+\s*/, ''))
    .filter(Boolean);
  const rest = [
    anyOf(positions.map(quote)),
    anyOf(where.map(quote)),
    anyOf(keywords.filter((k) => !k.startsWith('-')).map(quote)),
    ...without.map((k) => `-${quote(k)}`),
  ]
    .filter(Boolean)
    .join(' ');

  // n sites take n words plus the ORs between them.
  const perSearch = Math.max(1, Math.floor((MAX_WORDS - words(rest) + 1) / 2));
  const out: GoogleSearch[] = [];
  for (let i = 0; i < sites.length; i += perSearch) {
    const group = sites.slice(i, i + perSearch);
    const query = `${anyOf(group.map((g) => `site:${g.site}`))} ${rest}`;
    const url = new URL('https://www.google.com/search');
    url.searchParams.set('q', query);
    if (s.posted) url.searchParams.set('tbs', s.posted);
    out.push({ sites: group.map((g) => g.name), query, url: url.href });
  }
  return out;
}

/** True when even one site doesn't fit, so Google would drop the end of the query. */
export function isTooLong(search: GoogleSearch): boolean {
  return words(search.query) > MAX_WORDS;
}

/** Pages with no posting to log: Google itself, a new tab, browser pages. */
export function isSearchPage(href: string | undefined): boolean {
  if (!href) return false;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  if (/^(chrome|edge|dia|about):$/.test(url.protocol)) return true;
  return (
    /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(url.hostname) &&
    /^\/(search|webhp)?$/.test(url.pathname)
  );
}

const SEARCH_KEY = 'jobSearch';

/** The last search typed (this browser only). */
export async function getJobSearch(): Promise<JobSearch> {
  const got = await browser.storage.local.get(SEARCH_KEY);
  return { ...DEFAULT_SEARCH, ...(got[SEARCH_KEY] as Partial<JobSearch> | undefined) };
}

export async function saveJobSearch(s: JobSearch): Promise<void> {
  await browser.storage.local.set({ [SEARCH_KEY]: s });
}
