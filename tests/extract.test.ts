import { describe, expect, it } from 'vitest';
import {
  bulletPoints,
  cityFromLocationText,
  companyFromAtsUrl,
  detectWorkType,
  extractFromDocument,
  parseTitle,
} from '@/lib/extract';
import { loadFixture } from './helpers';

describe('extractFromDocument', () => {
  it('reads a JSON-LD JobPosting (Greenhouse)', () => {
    const job = extractFromDocument(
      loadFixture('greenhouse-jsonld.html'),
      'https://boards.greenhouse.io/northwind/jobs/123',
    );
    expect(job).toMatchObject({
      company: 'Northwind Labs',
      role: 'Associate Product Manager',
      city: 'San Francisco',
      salary: 95000,
      website: 'northwind.example',
    });
    expect(job.via[0]).toBe('jsonld');
  });

  it('handles @graph, string hiringOrganization, TELECOMMUTE and malformed JSON-LD', () => {
    const job = extractFromDocument(
      loadFixture('graph-remote.html'),
      'https://careers.contoso.example/jobs/9',
    );
    expect(job.company).toBe('Contoso');
    expect(job.role).toBe('Data Analyst');
    expect(job.workType).toBe('Remote');
    expect(job.salary).toBeUndefined(); // hourly pay is not mapped to the yearly Salary column
    expect(job.website).toBe('contoso.example');
  });

  it('falls back to meta tags', () => {
    const job = extractFromDocument(
      loadFixture('meta-only.html'),
      'https://jobs.lever.co/fabrikam/abc',
    );
    expect(job.company).toBe('Fabrikam');
    expect(job.role).toBe('Support Engineer');
    expect(job.website).toBeUndefined();
    expect(job.via).toContain('meta');
  });

  it('parses a LinkedIn guest title', () => {
    const job = extractFromDocument(
      loadFixture('linkedin-title.html'),
      'https://www.linkedin.com/jobs/view/4000000001/',
    );
    expect(job).toMatchObject({
      company: 'Adventure Works',
      role: 'Junior Data Engineer',
      city: 'Austin',
    });
  });

  it('reads the logged-in LinkedIn top card', () => {
    const job = extractFromDocument(
      loadFixture('linkedin-dom.html'),
      'https://www.linkedin.com/jobs/search/?currentJobId=4000000002',
    );
    expect(job).toMatchObject({
      company: 'Tailspin Toys',
      role: 'Software Engineer I',
      city: 'Seattle',
      workType: 'Hybrid',
    });
  });

  it('returns only `via` for an empty page', () => {
    const doc = new DOMParser().parseFromString(
      '<html><head></head><body></body></html>',
      'text/html',
    );
    expect(extractFromDocument(doc, 'https://linkedin.com/feed')).toEqual({ via: [] });
  });

  it('names the company from an ATS path when nothing else does', () => {
    const doc = new DOMParser().parseFromString('<html><head></head></html>', 'text/html');
    expect(extractFromDocument(doc, 'https://jobs.ashbyhq.com/acme-robotics/123').company).toBe(
      'Acme Robotics',
    );
  });
});

describe('parseTitle', () => {
  it.each([
    ['Software Engineer @ Acme', { role: 'Software Engineer', company: 'Acme' }],
    [
      'Software Engineer - Acme - Austin, TX - Indeed.com',
      { role: 'Software Engineer', company: 'Acme', city: 'Austin' },
    ],
    [
      'Acme - Software Engineer',
      { company: 'Acme', role: 'Software Engineer' },
      { host: 'jobs.lever.co' },
    ],
    ['Software Engineer | Acme', { role: 'Software Engineer', company: 'Acme' }],
    [
      'Acme | Software Engineer',
      { company: 'Acme', role: 'Software Engineer' },
      { siteName: 'Acme' },
    ],
    ['Software Engineer', { role: 'Software Engineer' }],
  ] as [string, object, { host?: string; siteName?: string }?][])('%s', (title, expected, opts) => {
    expect(parseTitle(title, opts)).toMatchObject(expected);
  });
});

describe('location helpers', () => {
  it('detects work type', () => {
    expect(detectWorkType('Hybrid · Full-time')).toBe('Hybrid');
    expect(detectWorkType('United States (Remote)')).toBe('Remote');
    expect(detectWorkType('On-site')).toBe('On-site');
    expect(detectWorkType('Austin, TX')).toBeUndefined();
  });

  it('takes the first segment as the city', () => {
    expect(cityFromLocationText('Austin, TX, United States')).toBe('Austin');
    expect(cityFromLocationText('Remote')).toBeUndefined();
    expect(cityFromLocationText('United States')).toBeUndefined();
  });
});

describe('companyFromAtsUrl', () => {
  it.each([
    ['https://job-boards.greenhouse.io/acme-robotics/jobs/1', 'Acme Robotics'],
    ['https://boards.greenhouse.io/embed/job_app?for=northwind&token=1', 'Northwind'],
    ['https://jobs.smartrecruiters.com/Contoso/7444-pm', 'Contoso'],
    ['https://apply.workable.com/fabrikam/j/ABC/', 'Fabrikam'],
    ['https://jobs.jobvite.com/tailspin/job/o1', 'Tailspin'],
    ['https://ats.rippling.com/wingtip/jobs/1', 'Wingtip'],
    ['https://adventure-works.breezy.hr/p/abc', 'Adventure Works'],
    ['https://litware.teamtailor.com/jobs/1', 'Litware'],
    ['https://proseware.applytojob.com/apply/x', 'Proseware'],
    ['https://contoso.bamboohr.com/careers/42', 'Contoso'],
    ['https://careers-fabrikam.icims.com/jobs/1/job', 'Fabrikam'],
    ['https://acme.wd1.myworkdayjobs.com/x', 'Acme'],
  ])('%s -> %s', (url, company) => {
    expect(companyFromAtsUrl(new URL(url))).toBe(company);
  });

  it('skips generic slugs', () => {
    expect(companyFromAtsUrl(new URL('https://careers.icims.com/jobs/1'))).toBeUndefined();
    expect(companyFromAtsUrl(new URL('https://jobs.lever.co/'))).toBeUndefined();
  });
});

it('bulletPoints keeps the posting’s own points, not menus, links or controls', () => {
  const doc = new DOMParser().parseFromString(
    `<nav><ul><li>Products and services</li></ul></nav>
     <ul><li><a href="/x">Another job you might like</a></li><li>Short</li>
     <li>3+ years of <b>SQL</b>\n and Python.</li><li>3+ years of SQL and Python</li>
     <li>Benefits we offer <ul><li>Medical, dental and vision</li></ul></li>
     <li>${'long '.repeat(40)}</li></ul>`,
    'text/html',
  );
  expect(bulletPoints(doc)).toEqual(['3+ years of SQL and Python', 'Medical, dental and vision']);
});
