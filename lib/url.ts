/** Query params that never identify a posting; removed before saving or comparing links. */
const TRACKING_PARAMS = new Set([
  'gclid',
  'fbclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'trk',
  'trkinfo',
  'trackingid',
  'refid',
  'lipi',
  'gh_src',
  'lever-source',
  'lever-origin',
]);

/**
 * Canonical form of a job posting URL, used as the duplicate key.
 * LinkedIn search URLs with `currentJobId` become `/jobs/view/<id>/`.
 * Indeed `vjk`/`jk` become `/viewjob?jk=<id>`.
 */
export function normalizeLink(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw.trim();
  }
  u.hash = '';
  const host = u.hostname.replace(/^www\./, '');

  if (host.endsWith('linkedin.com')) {
    const id =
      u.searchParams.get('currentJobId') ??
      u.pathname.match(/\/jobs\/view\/(?:[^/]*?-)?(\d+)/)?.[1];
    if (id) return `https://www.linkedin.com/jobs/view/${id}/`;
  }

  if (host.endsWith('indeed.com')) {
    const jk = u.searchParams.get('jk') ?? u.searchParams.get('vjk');
    if (jk) return `https://${u.hostname}/viewjob?jk=${jk}`;
  }

  // Greenhouse embed (company-site iframe) → the posting's own page.
  if (host.endsWith('greenhouse.io') && u.pathname.startsWith('/embed/job_app')) {
    const board = u.searchParams.get('for');
    const token = u.searchParams.get('token');
    if (board && token) return `https://job-boards.greenhouse.io/${board}/jobs/${token}`;
  }

  // Ashby embed: same posting with `embed=js` added.
  if (host === 'jobs.ashbyhq.com') u.searchParams.delete('embed');

  for (const key of [...u.searchParams.keys()]) {
    const k = key.toLowerCase();
    if (k.startsWith('utm_') || TRACKING_PARAMS.has(k)) u.searchParams.delete(key);
  }
  let out = u.toString();
  if (out.endsWith('?')) out = out.slice(0, -1);
  return out;
}

export type SourceName = 'LinkedIn' | 'Indeed' | 'Handshake' | 'Direct';

export function sourceFromHost(url: string): SourceName {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 'Direct';
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'LinkedIn';
  if (host === 'indeed.com' || host.endsWith('.indeed.com')) return 'Indeed';
  if (host.endsWith('joinhandshake.com') || host.endsWith('handshake.com')) return 'Handshake';
  return 'Direct';
}

/** Hosts that belong to a job board or ATS, never to the hiring company. */
const BOARD_HOSTS = [
  'linkedin.com',
  'indeed.com',
  'joinhandshake.com',
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'myworkdayjobs.com',
  'workday.com',
  'smartrecruiters.com',
  'icims.com',
  'jobvite.com',
  'bamboohr.com',
  'workable.com',
  'ziprecruiter.com',
  'glassdoor.com',
  'wellfound.com',
  'rippling.com',
  'paylocity.com',
  'ultipro.com',
  'taleo.net',
  'successfactors.com',
  'oraclecloud.com',
  'breezy.hr',
  'recruitee.com',
  'jazzhr.com',
  'applytojob.com',
  'teamtailor.com',
  'dover.com',
  'adp.com',
  'successfactors.eu',
];

export function isBoardHost(host: string): boolean {
  const h = host.toLowerCase();
  return BOARD_HOSTS.some((b) => h === b || h.endsWith(`.${b}`));
}

/** Registrable-ish domain: drops www/careers/jobs/boards prefixes. */
export function bareDomain(host: string): string {
  return host.toLowerCase().replace(/^(www|careers|jobs|job|apply|boards|talent)\./, '');
}

/**
 * Company domain for the Website column.
 * Prefers an explicit company URL (from JSON-LD), else the page host unless it is a board/ATS.
 */
export function websiteFrom(pageUrl: string, companyUrl?: string): string {
  for (const candidate of [companyUrl, pageUrl]) {
    if (!candidate) continue;
    try {
      const host = new URL(candidate).hostname;
      if (host && !isBoardHost(host)) return bareDomain(host);
    } catch {
      // not a URL
    }
  }
  return '';
}
