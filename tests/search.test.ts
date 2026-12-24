import { describe, expect, it } from 'vitest';
import {
  buildSearches,
  DEFAULT_SEARCH,
  isSearchPage,
  isTooLong,
  MAX_WORDS,
  SEARCH_SITES,
  type JobSearch,
} from '@/lib/search';

const search = (patch: Partial<JobSearch>) =>
  buildSearches({ ...DEFAULT_SEARCH, sites: ['Ashby'], ...patch });

describe('buildSearches', () => {
  it('needs a position and a site', () => {
    expect(search({ positions: ' , ' })).toEqual([]);
    expect(search({ positions: 'data analyst', sites: [] })).toEqual([]);
  });

  it('builds site, title and place groups', () => {
    const [s] = search({
      positions: 'recruiting coordinator, talent coordinator',
      locations: 'Los Angeles',
      remote: true,
    });
    expect(s!.query).toBe(
      'site:jobs.ashbyhq.com ("recruiting coordinator" OR "talent coordinator") ("Los Angeles" OR "remote")',
    );
    const url = new URL(s!.url);
    expect(url.origin + url.pathname).toBe('https://www.google.com/search');
    expect(url.searchParams.get('q')).toBe(s!.query);
    expect(url.searchParams.get('tbs')).toBe('qdr:w');
  });

  it('leaves the date filter out for any time', () => {
    const [s] = search({ positions: 'analyst', posted: '' });
    expect(new URL(s!.url).searchParams.has('tbs')).toBe(false);
  });

  it('drops a state typed after its city, but keeps states on their own', () => {
    const q = (locations: string) => search({ positions: 'analyst', locations })[0]!.query;
    expect(q('Los Angeles, CA')).toBe('site:jobs.ashbyhq.com "analyst" "Los Angeles"');
    expect(q('Austin, Texas, Reno, NV')).toBe(
      'site:jobs.ashbyhq.com "analyst" ("Austin" OR "Reno")',
    );
    expect(q('California, Texas')).toBe(
      'site:jobs.ashbyhq.com "analyst" ("California" OR "Texas")',
    );
    expect(q('San Francisco, New York')).toContain('("San Francisco" OR "New York")');
  });

  it('excludes keywords that start with a minus', () => {
    const [s] = search({ positions: 'analyst', keywords: 'entry level, new grad, -senior, -' });
    expect(s!.query).toBe(
      'site:jobs.ashbyhq.com "analyst" ("entry level" OR "new grad") -"senior"',
    );
  });

  it('strips typed quotes and repeats', () => {
    const [s] = search({ positions: '"Data Analyst", “data analyst”' });
    expect(s!.query).toBe('site:jobs.ashbyhq.com "Data Analyst"');
  });

  it('spreads sites over several searches to stay within the word limit', () => {
    const all = SEARCH_SITES.map((s) => s.name);
    const many = search({
      sites: all,
      positions: 'technical support specialist, it support specialist, help desk analyst',
      locations: 'Los Angeles, San Francisco',
      remote: true,
    });
    expect(many.length).toBeGreaterThan(1);
    expect(many.flatMap((s) => s.sites)).toEqual(all);
    for (const s of many) expect(s.query.split(' ').length).toBeLessThanOrEqual(MAX_WORDS);
  });

  it('flags a query that is too long even with one site', () => {
    const [s] = search({ positions: Array.from({ length: 20 }, (_, i) => `role ${i}`).join(',') });
    expect(isTooLong(s!)).toBe(true);
  });
});

describe('isSearchPage', () => {
  it.each([
    'https://www.google.com/',
    'https://www.google.com/search?q=jobs',
    'https://www.google.co.uk/search?q=jobs',
    'chrome://newtab/',
    'about:blank',
  ])('%s', (url) => expect(isSearchPage(url)).toBe(true));

  it.each([
    'https://www.google.com/about/careers/applications/jobs/results/123',
    'https://careers.google.com/jobs/1',
    'https://google.evil.example/search',
    'https://jobs.lever.co/acme/1',
    '',
    undefined,
  ])('not %s', (url) => expect(isSearchPage(url)).toBe(false));
});
