/**
 * Job sites where the Tachion circle appears. `matches` become the content
 * script's match patterns (and so the extension's host access); `isPosting`
 * narrows sites where only some pages are job postings.
 */
export interface JobSite {
  name: string;
  matches: string[];
  isPosting?: (url: URL) => boolean;
}

const has = (url: URL, ...keys: string[]) => keys.some((k) => url.searchParams.has(k));

export const JOB_SITES: JobSite[] = [
  {
    name: 'Greenhouse',
    matches: ['https://boards.greenhouse.io/*', 'https://job-boards.greenhouse.io/*'],
  },
  { name: 'Workday', matches: ['https://*.myworkdayjobs.com/*'] },
  { name: 'Lever', matches: ['https://jobs.lever.co/*'] },
  { name: 'Ashby', matches: ['https://jobs.ashbyhq.com/*'] },
  { name: 'iCIMS', matches: ['https://*.icims.com/*'] },
  {
    name: 'SAP SuccessFactors',
    matches: ['https://*.successfactors.com/*', 'https://jobs.sap.com/*'],
  },
  {
    name: 'Oracle Taleo / Oracle Recruiting',
    matches: ['https://*.taleo.net/*', 'https://*.oraclecloud.com/*'],
    // oraclecloud.com also hosts ERP, HR self-service, etc.; only the candidate site counts.
    isPosting: (u) =>
      u.hostname.endsWith('taleo.net') || /\/CandidateExperience\//i.test(u.pathname),
  },
  { name: 'SmartRecruiters', matches: ['https://jobs.smartrecruiters.com/*'] },
  { name: 'Workable', matches: ['https://apply.workable.com/*'] },
  { name: 'Jobvite', matches: ['https://jobs.jobvite.com/*'] },
  { name: 'BambooHR', matches: ['https://*.bamboohr.com/careers*'] },
  { name: 'Rippling', matches: ['https://ats.rippling.com/*'] },
  { name: 'JazzHR', matches: ['https://*.applytojob.com/*'] },
  { name: 'Paylocity', matches: ['https://recruiting.paylocity.com/*'] },
  { name: 'UKG (UltiPro)', matches: ['https://recruiting.ultipro.com/*'] },
  {
    name: 'ADP',
    matches: ['https://workforcenow.adp.com/*'],
    isPosting: (u) => /recruitment/i.test(u.pathname + u.search),
  },
  { name: 'Breezy HR', matches: ['https://*.breezy.hr/*'] },
  { name: 'Teamtailor', matches: ['https://*.teamtailor.com/*'] },
  {
    name: 'Dover',
    matches: ['https://app.dover.com/*'],
    isPosting: (u) => /^\/(apply|jobs)\//i.test(u.pathname),
  },
  {
    name: 'LinkedIn',
    // Whole site so single-page navigation from the feed into /jobs is noticed.
    matches: ['https://*.linkedin.com/*'],
    isPosting: (u) =>
      /^\/jobs\/view\//.test(u.pathname) ||
      (u.pathname.startsWith('/jobs/') && has(u, 'currentJobId')),
  },
  {
    name: 'Indeed',
    matches: ['https://*.indeed.com/*'],
    isPosting: (u) => /^\/(viewjob|rc\/clk|m\/viewjob)/.test(u.pathname) || has(u, 'jk', 'vjk'),
  },
  {
    name: 'Handshake',
    matches: ['https://joinhandshake.com/*', 'https://*.joinhandshake.com/*'],
    isPosting: (u) => /\/(jobs|job-search|postings)\/\d+/.test(u.pathname),
  },
];

/** Every match pattern, for the content script and web-accessible resources. */
export const JOB_SITE_MATCHES: string[] = JOB_SITES.flatMap((s) => s.matches);

/** Chrome-style match pattern test (scheme, host with optional leading `*.`, path glob). */
export function matchesPattern(pattern: string, url: URL): boolean {
  const m = pattern.match(/^(https?|\*):\/\/([^/]+)(\/.*)$/);
  if (!m) return false;
  const [, scheme, host, path] = m as unknown as [string, string, string, string];
  if (scheme !== '*' && `${scheme}:` !== url.protocol) return false;
  const hostname = host.replace(/:\d+$/, '');
  if (hostname.startsWith('*.')) {
    const base = hostname.slice(2);
    if (url.hostname !== base && !url.hostname.endsWith(`.${base}`)) return false;
  } else if (url.hostname !== hostname) return false;
  const pathRe = new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  return pathRe.test(url.pathname + url.search);
}

/** The job site this URL belongs to, if it is a posting the circle should appear on. */
export function jobSiteFor(href: string): JobSite | undefined {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return undefined;
  }
  const site = JOB_SITES.find((s) => s.matches.some((p) => matchesPattern(p, url)));
  if (!site) return undefined;
  return !site.isPosting || site.isPosting(url) ? site : undefined;
}

/**
 * Company sites often embed a board in an iframe that shows either the list of jobs or
 * one posting. Inside such a frame the circle appears only for a single posting.
 */
const EMBED_POSTING: { host: RegExp; isPosting: (u: URL) => boolean }[] = [
  {
    host: /(^|\.)greenhouse\.io$/,
    isPosting: (u) => /\/jobs\/\d+/.test(u.pathname) || has(u, 'token'),
  },
  {
    host: /^jobs\.ashbyhq\.com$/,
    isPosting: (u) => /^\/[^/]+\/[0-9a-f-]{36}(\/|$)/i.test(u.pathname),
  },
  {
    host: /^jobs\.lever\.co$/,
    isPosting: (u) => /^\/[^/]+\/[0-9a-f-]{36}(\/|$)/i.test(u.pathname),
  },
];

/** A posting on a job site, shown inside another site's iframe. */
export function isEmbeddedPosting(href: string): boolean {
  if (!jobSiteFor(href)) return false;
  const url = new URL(href);
  const rule = EMBED_POSTING.find((r) => r.host.test(url.hostname));
  return rule ? rule.isPosting(url) : true;
}

/** True when this origin is itself one of the job sites (then its own circle is enough). */
export function isJobSiteOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  return JOB_SITES.some((s) =>
    s.matches.some((p) => matchesPattern(p.replace(/^([^:]+:\/\/[^/]+)\/.*$/, '$1/*'), url)),
  );
}
