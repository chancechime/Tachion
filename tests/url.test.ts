import { describe, expect, it } from 'vitest';
import { normalizeLink, sourceFromHost, websiteFrom } from '@/lib/url';

describe('normalizeLink', () => {
  it('cleans embedded ATS links', () => {
    expect(
      normalizeLink(
        'https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e?utm_source=Ymwyz3wXD9&embed=js',
      ),
    ).toBe('https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e');
    expect(
      normalizeLink('https://boards.greenhouse.io/embed/job_app?for=contoso&token=4012345&b=x'),
    ).toBe('https://job-boards.greenhouse.io/contoso/jobs/4012345');
  });

  it('canonicalizes LinkedIn search and view URLs', () => {
    expect(
      normalizeLink('https://www.linkedin.com/jobs/search/?currentJobId=123&keywords=pm&geoId=1'),
    ).toBe('https://www.linkedin.com/jobs/view/123/');
    expect(
      normalizeLink('https://www.linkedin.com/jobs/view/associate-pm-at-acme-456?trk=abc&refId=x'),
    ).toBe('https://www.linkedin.com/jobs/view/456/');
    expect(normalizeLink('https://linkedin.com/jobs/view/789/')).toBe(
      'https://www.linkedin.com/jobs/view/789/',
    );
  });

  it('canonicalizes Indeed job keys', () => {
    expect(normalizeLink('https://www.indeed.com/jobs?q=pm&vjk=abc123')).toBe(
      'https://www.indeed.com/viewjob?jk=abc123',
    );
  });

  it('strips tracking params and hash, keeps meaningful params', () => {
    expect(
      normalizeLink(
        'https://boards.greenhouse.io/acme/jobs/1?gh_src=x&utm_source=li&utm_medium=s#apply',
      ),
    ).toBe('https://boards.greenhouse.io/acme/jobs/1');
    expect(normalizeLink('https://acme.example/careers?id=42&utm_campaign=z')).toBe(
      'https://acme.example/careers?id=42',
    );
  });

  it('leaves non-URLs alone', () => {
    expect(normalizeLink('  not a url ')).toBe('not a url');
  });
});

describe('sourceFromHost', () => {
  it.each([
    ['https://www.linkedin.com/jobs/view/1', 'LinkedIn'],
    ['https://uk.linkedin.com/jobs/view/1', 'LinkedIn'],
    ['https://www.indeed.com/viewjob?jk=1', 'Indeed'],
    ['https://app.joinhandshake.com/jobs/1', 'Handshake'],
    ['https://boards.greenhouse.io/acme/jobs/1', 'Direct'],
    ['https://acme.wd5.myworkdayjobs.com/en-US/careers/job/1', 'Direct'],
    ['https://careers.acme.example/1', 'Direct'],
    ['https://notlinkedin.com/x', 'Direct'],
    ['garbage', 'Direct'],
  ])('%s -> %s', (url, source) => {
    expect(sourceFromHost(url)).toBe(source);
  });
});

describe('websiteFrom', () => {
  it('uses the company URL first', () => {
    expect(
      websiteFrom('https://boards.greenhouse.io/acme/jobs/1', 'https://www.acme.example/'),
    ).toBe('acme.example');
  });
  it('skips job boards and ATS hosts', () => {
    expect(websiteFrom('https://boards.greenhouse.io/acme/jobs/1')).toBe('');
    expect(websiteFrom('https://acme.wd1.myworkdayjobs.com/x')).toBe('');
    expect(websiteFrom('https://www.linkedin.com/jobs/view/1')).toBe('');
  });
  it('strips careers/jobs subdomains from company sites', () => {
    expect(websiteFrom('https://careers.acme.example/job/1')).toBe('acme.example');
  });
});
