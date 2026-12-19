import { describe, expect, it } from 'vitest';
import {
  isEmbeddedPosting,
  isJobSiteOrigin,
  jobSiteFor,
  JOB_SITE_MATCHES,
  matchesPattern,
} from '@/lib/sites';

describe('jobSiteFor', () => {
  it.each([
    ['https://boards.greenhouse.io/acme/jobs/123', 'Greenhouse'],
    ['https://job-boards.greenhouse.io/acme/jobs/123', 'Greenhouse'],
    ['https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Austin/PM_R1', 'Workday'],
    ['https://jobs.lever.co/acme/abc-123', 'Lever'],
    ['https://jobs.ashbyhq.com/acme/abc', 'Ashby'],
    ['https://careers-acme.icims.com/jobs/123/pm/job', 'iCIMS'],
    ['https://career4.successfactors.com/sfcareer/jobreqcareer?jobId=1', 'SAP SuccessFactors'],
    ['https://jobs.sap.com/job/Palo-Alto-PM/123/', 'SAP SuccessFactors'],
    [
      'https://acme.taleo.net/careersection/2/jobdetail.ftl?job=1',
      'Oracle Taleo / Oracle Recruiting',
    ],
    [
      'https://abcd.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/123',
      'Oracle Taleo / Oracle Recruiting',
    ],
    ['https://jobs.smartrecruiters.com/Acme/7444-pm', 'SmartRecruiters'],
    ['https://apply.workable.com/acme/j/ABC123/', 'Workable'],
    ['https://jobs.jobvite.com/acme/job/oABC', 'Jobvite'],
    ['https://acme.bamboohr.com/careers/42', 'BambooHR'],
    ['https://ats.rippling.com/acme/jobs/abc', 'Rippling'],
    ['https://acme.applytojob.com/apply/abc/PM', 'JazzHR'],
    ['https://recruiting.paylocity.com/Recruiting/Jobs/Details/123', 'Paylocity'],
    [
      'https://recruiting.ultipro.com/ACM1000/JobBoard/abc/OpportunityDetail?opportunityId=1',
      'UKG (UltiPro)',
    ],
    ['https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=1', 'ADP'],
    ['https://acme.breezy.hr/p/abc-pm', 'Breezy HR'],
    ['https://acme.teamtailor.com/jobs/123-pm', 'Teamtailor'],
    ['https://app.dover.com/apply/Acme/abc', 'Dover'],
    ['https://www.linkedin.com/jobs/view/4000000001/', 'LinkedIn'],
    ['https://www.linkedin.com/jobs/search/?currentJobId=4000000001', 'LinkedIn'],
    ['https://www.linkedin.com/jobs/collections/recommended/?currentJobId=1', 'LinkedIn'],
    ['https://www.indeed.com/viewjob?jk=abc', 'Indeed'],
    ['https://www.indeed.com/jobs?q=pm&vjk=abc', 'Indeed'],
    ['https://app.joinhandshake.com/jobs/12345', 'Handshake'],
    ['https://app.joinhandshake.com/stu/jobs/12345', 'Handshake'],
  ])('%s -> %s', (url, name) => {
    expect(jobSiteFor(url)?.name).toBe(name);
  });

  it.each([
    'https://www.linkedin.com/feed/',
    'https://www.linkedin.com/jobs/',
    'https://www.linkedin.com/in/someone/',
    'https://www.indeed.com/',
    'https://www.indeed.com/jobs?q=pm',
    'https://app.joinhandshake.com/stu/postings',
    'https://abcd.fa.us2.oraclecloud.com/fscmUI/faces/FuseWelcome',
    'https://workforcenow.adp.com/theme/index.html#/Myself',
    'https://app.dover.com/home',
    'https://acme.bamboohr.com/home',
    'https://example.com/jobs/1',
    'https://notgreenhouse.io/acme/jobs/1',
    'not a url',
  ])('no circle on %s', (url) => {
    expect(jobSiteFor(url)).toBeUndefined();
  });
});

describe('matchesPattern', () => {
  it('handles wildcard subdomains, exact hosts and path globs', () => {
    expect(matchesPattern('https://*.icims.com/*', new URL('https://icims.com/x'))).toBe(true);
    expect(matchesPattern('https://*.icims.com/*', new URL('http://a.icims.com/x'))).toBe(false);
    expect(
      matchesPattern(
        'https://*.bamboohr.com/careers*',
        new URL('https://a.bamboohr.com/careers/1'),
      ),
    ).toBe(true);
    expect(
      matchesPattern('https://*.bamboohr.com/careers*', new URL('https://a.bamboohr.com/home')),
    ).toBe(false);
  });
  it('has only valid https match patterns', () => {
    for (const p of JOB_SITE_MATCHES) expect(p).toMatch(/^https:\/\/(\*\.)?[a-z0-9.-]+\/.*$/);
  });
});

describe('isEmbeddedPosting', () => {
  it.each([
    'https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e?utm_source=Ymwyz3wXD9&embed=js',
    'https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e/application?embed=js',
    'https://boards.greenhouse.io/embed/job_app?for=contoso&token=4012345',
    'https://job-boards.greenhouse.io/contoso/jobs/4012345',
    'https://jobs.lever.co/contoso/0b5c8a7e-1f2d-4c3b-9a8e-7d6c5b4a3f21',
    'https://apply.workable.com/contoso/j/ABC123/',
  ])('counts %s', (href) => expect(isEmbeddedPosting(href)).toBe(true));

  it.each([
    'https://jobs.ashbyhq.com/finvari?embed=js',
    'https://boards.greenhouse.io/embed/job_board?for=contoso',
    'https://jobs.lever.co/contoso',
    'https://www.linkedin.com/feed/',
    'https://www.youtube.com/embed/abc',
  ])('skips %s', (href) => expect(isEmbeddedPosting(href)).toBe(false));
});

describe('isJobSiteOrigin', () => {
  it('knows job-site origins', () => {
    expect(isJobSiteOrigin('https://www.linkedin.com')).toBe(true);
    expect(isJobSiteOrigin('https://jobs.ashbyhq.com')).toBe(true);
    expect(isJobSiteOrigin('https://acme.wd5.myworkdayjobs.com')).toBe(true);
  });
  it('treats company sites and junk as not a job site', () => {
    expect(isJobSiteOrigin('https://finvari.com')).toBe(false);
    expect(isJobSiteOrigin('')).toBe(false);
  });
});
