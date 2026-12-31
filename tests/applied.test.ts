import { describe, expect, it } from 'vitest';
import {
  appliedPageOf,
  cleanJob,
  findVisit,
  isConfirmed,
  linkVariants,
  postingLink,
  putVisit,
  VISIT_TTL_MS,
  type Visit,
} from '@/lib/applied';

const UUID = 'ac978161-6f46-4f6b-ad9e-a258e642751c';
const doc = (body: string) =>
  new DOMParser().parseFromString(`<html><body>${body}</body></html>`, 'text/html');
const confirmed = (href: string, body: string) => {
  const page = appliedPageOf(href);
  return page !== null && isConfirmed(page, doc(body));
};

/** Markup seen on live pages, 2026-12-31 (shortened). */
const GREENHOUSE_DONE =
  '<main><div class="confirmation"><div class="confirmation__content"><h1>Thank you for applying.</h1></div></div></main>';
const LEVER_DONE =
  '<div class="confirmation-message"><h3 data-qa="msg-submit-success">Application submitted!</h3></div>';
const ASHBY_DONE =
  '<div class="_x ashby-application-form-success-container"><div role="status"><h2>Success</h2><p>Hooray</p></div></div>';

describe('appliedPageOf', () => {
  it.each([
    ['https://job-boards.greenhouse.io/acme/jobs/123', 'greenhouse:123', 'posting'],
    ['https://boards.greenhouse.io/acme/jobs/123?gh_src=x', 'greenhouse:123', 'posting'],
    [
      'https://job-boards.greenhouse.io/acme/jobs/123/confirmation',
      'greenhouse:123',
      'confirmation',
    ],
    [
      'https://job-boards.greenhouse.io/embed/job_app?for=acme&token=123',
      'greenhouse:123',
      'posting',
    ],
    [
      'https://job-boards.greenhouse.io/embed/job_app/confirmation?for=acme&token=123',
      'greenhouse:123',
      'confirmation',
    ],
    [`https://jobs.lever.co/acme/${UUID}`, `lever:${UUID}`, 'posting'],
    [`https://jobs.lever.co/acme/${UUID}/apply?lever-source=x`, `lever:${UUID}`, 'form'],
    [`https://jobs.lever.co/acme/${UUID.toUpperCase()}/thanks/`, `lever:${UUID}`, 'confirmation'],
    [`https://jobs.ashbyhq.com/acme/${UUID}`, `ashby:${UUID}`, 'posting'],
    [`https://jobs.ashbyhq.com/acme/${UUID}/application?embed=js`, `ashby:${UUID}`, 'posting'],
  ])('%s', (href, key, stage) => {
    expect(appliedPageOf(href)).toMatchObject({ key, stage });
  });

  it.each([
    'https://my.greenhouse.io/applications',
    'https://job-boards.greenhouse.io/acme',
    'https://job-boards.greenhouse.io/confirmation',
    'https://job-boards.greenhouse.io/embed/job_board?for=acme',
    'https://jobs.lever.co/acme',
    'https://jobs.lever.co/acme/thanks',
    'https://jobs.ashbyhq.com/acme',
    'https://www.linkedin.com/my-items/saved-jobs/?cardType=APPLIED',
    'https://acme.wd1.myworkdayjobs.com/en-US/careers/userHome',
    `https://jobs.lever.co.evil.example/acme/${UUID}/thanks`,
    `http://jobs.lever.co/acme/${UUID}/thanks`,
    'not a url',
  ])('is nothing for %s', (href) => expect(appliedPageOf(href)).toBeNull());
});

describe('isConfirmed', () => {
  it('needs both the address and the element on Greenhouse and Lever', () => {
    const gh = 'https://job-boards.greenhouse.io/acme/jobs/123';
    expect(confirmed(`${gh}/confirmation`, GREENHOUSE_DONE)).toBe(true);
    expect(confirmed(gh, GREENHOUSE_DONE)).toBe(false);
    expect(confirmed(`${gh}/confirmation`, '<h1>Page not found</h1>')).toBe(false);
    const lever = `https://jobs.lever.co/acme/${UUID}`;
    expect(confirmed(`${lever}/thanks`, LEVER_DONE)).toBe(true);
    expect(confirmed(`${lever}/apply`, LEVER_DONE)).toBe(false);
    expect(confirmed(`${lever}/thanks`, '<h1>404</h1>')).toBe(false);
  });

  it('uses the success element on Ashby, whatever the message says', () => {
    const href = `https://jobs.ashbyhq.com/acme/${UUID}/application`;
    expect(confirmed(href, ASHBY_DONE)).toBe(true);
    expect(
      confirmed(href, '<div class="ashby-application-form-failure-container">Success</div>'),
    ).toBe(false);
  });

  it('ignores postings and lists that merely say thank you for applying', () => {
    const text =
      '<h1>Analyst</h1><p>Thank you for applying. Your application has been received. Application submitted!</p>';
    expect(confirmed('https://job-boards.greenhouse.io/acme/jobs/123', text)).toBe(false);
    expect(confirmed(`https://jobs.lever.co/acme/${UUID}`, text)).toBe(false);
    expect(confirmed(`https://jobs.ashbyhq.com/acme/${UUID}`, text)).toBe(false);
    expect(confirmed('https://my.greenhouse.io/applications', text + GREENHOUSE_DONE)).toBe(false);
  });
});

describe('postingLink', () => {
  it.each([
    [
      `https://jobs.lever.co/acme/${UUID}/apply?lever-source=x`,
      `https://jobs.lever.co/acme/${UUID}`,
    ],
    [
      `https://jobs.ashbyhq.com/acme/${UUID}/application?embed=js&utm_source=x`,
      `https://jobs.ashbyhq.com/acme/${UUID}`,
    ],
    [
      'https://job-boards.greenhouse.io/embed/job_app?for=acme&token=123',
      'https://job-boards.greenhouse.io/acme/jobs/123',
    ],
    ['https://boards.greenhouse.io/acme/jobs/123', 'https://boards.greenhouse.io/acme/jobs/123'],
  ])('%s', (href, link) => expect(postingLink(href)).toBe(link));

  it('looks for rows logged under the other addresses of the same posting', () => {
    expect(linkVariants(`https://jobs.lever.co/acme/${UUID}`)).toContain(
      `https://jobs.lever.co/acme/${UUID}/apply`,
    );
    expect(linkVariants(`https://jobs.ashbyhq.com/acme/${UUID}`)).toContain(
      `https://jobs.ashbyhq.com/acme/${UUID}/application`,
    );
    expect(linkVariants('https://boards.greenhouse.io/acme/jobs/123')).toContain(
      'https://job-boards.greenhouse.io/acme/jobs/123',
    );
  });
});

describe('visits', () => {
  const visit = (over: Partial<Visit> = {}): Visit => ({
    tabId: 1,
    key: 'greenhouse:1',
    url: 'https://job-boards.greenhouse.io/acme/jobs/1',
    stage: 'posting',
    job: { company: 'Acme', role: 'Analyst', via: ['jsonld'] },
    at: 1000,
    ...over,
  });

  it('matches the tab and the posting, until it expires', () => {
    const all = putVisit([], visit(), 1000);
    expect(findVisit(all, 1, 'greenhouse:1', 2000)?.job.company).toBe('Acme');
    expect(findVisit(all, 2, 'greenhouse:1', 2000)).toBeUndefined();
    expect(findVisit(all, 1, 'greenhouse:2', 2000)).toBeUndefined();
    expect(findVisit(all, 1, 'greenhouse:1', 1000 + VISIT_TTL_MS)).toBeUndefined();
  });

  it('a later read of the posting replaces the first, with nothing left over', () => {
    let all = putVisit([], visit({ job: { company: 'Old', salary: 5, via: [] } }), 1000);
    all = putVisit(all, visit({ job: { company: 'New', via: [] }, at: 2000 }), 2000);
    expect(all).toHaveLength(1);
    expect(all[0]!.job).toEqual({ company: 'New', via: [] });
  });

  it('the application form only fills gaps the posting left', () => {
    let all = putVisit([], visit({ job: { company: 'Acme', city: 'Austin', via: [] } }), 1000);
    all = putVisit(
      all,
      visit({ stage: 'form', job: { company: 'X', role: 'Analyst', via: [] }, at: 2000 }),
      2000,
    );
    expect(all[0]!.job).toMatchObject({ company: 'Acme', role: 'Analyst', city: 'Austin' });
    expect(all[0]!.at).toBe(2000);
  });

  it('keeps a bounded number', () => {
    let all: Visit[] = [];
    for (let i = 0; i < 80; i++) all = putVisit(all, visit({ key: `greenhouse:${i}`, at: i }), i);
    expect(all).toHaveLength(50);
    expect(all.some((v) => v.key === 'greenhouse:79')).toBe(true);
  });
});

describe('cleanJob', () => {
  it('keeps known fields of the right type and caps text', () => {
    const job = cleanJob({
      company: 'A'.repeat(1000),
      role: 7,
      salary: Number.NaN,
      workType: 'Moon',
      locationHints: ['Austin', 3],
      notes: 'ok',
      evil: 'x',
      via: ['jsonld', 'nope'],
    });
    expect(job.company).toHaveLength(300);
    expect(job).toEqual({
      company: job.company,
      notes: 'ok',
      locationHints: ['Austin'],
      via: ['jsonld'],
    });
    expect(cleanJob(null)).toEqual({ via: [] });
  });
});
