import { cityFromStateText } from './regions';
import { websiteFrom } from './url';

export { cityFromStateText };

export type WorkType = 'Hybrid' | 'Remote' | 'On-site';

export interface ExtractedJob {
  company?: string;
  role?: string;
  city?: string;
  workType?: WorkType;
  /** Yearly salary (lower bound of a range). Hourly/monthly pay is not mapped. */
  salary?: number;
  website?: string;
  /** Pay, schedule and benefits lines for the Notes field (same shape as Claude's notes). */
  notes?: string;
  /** The posting's bullet points, offered while typing Notes. */
  bullets?: string[];
  /** Raw location text from the page (JSON-LD, location lines, the line under the title), for lib/places.ts. */
  locationHints?: string[];
  /** Posted by a staffing agency ("on behalf of our client …"); the agency's name when known. */
  agency?: string;
  /** Which layer produced the result, for debugging and tests. */
  via: ('jsonld' | 'dom' | 'body' | 'meta' | 'title' | 'text')[];
}

type Json = Record<string, unknown>;

const clean = (s: unknown): string | undefined => {
  if (typeof s !== 'string') return undefined;
  const t = decodeEntities(s).replace(/\s+/g, ' ').trim();
  return t || undefined;
};

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

const asArray = <T>(v: T | T[] | undefined | null): T[] =>
  v == null ? [] : Array.isArray(v) ? v : [v];

function hasType(node: Json, type: string): boolean {
  return asArray(node['@type'] as string | string[]).some(
    (t) => typeof t === 'string' && t.toLowerCase() === type.toLowerCase(),
  );
}

/** All JSON-LD nodes on the page, with arrays and @graph flattened. */
export function jsonLdNodes(doc: Document): Json[] {
  const out: Json[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') {
      const node = v as Json;
      out.push(node);
      if (node['@graph']) visit(node['@graph']);
    }
  };
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(script.textContent ?? ''));
    } catch {
      // malformed JSON-LD is common; skip it
    }
  }
  return out;
}

export function detectWorkType(text: string | undefined): WorkType | undefined {
  if (!text) return undefined;
  const t = text.toLowerCase();
  if (/\bhybrid\b/.test(t)) return 'Hybrid';
  if (/\bremote\b|\btelecommute\b|work from home/.test(t)) return 'Remote';
  if (/\bon[\s-]?site\b|\bin[\s-]office\b/.test(t)) return 'On-site';
  return undefined;
}

/** "Austin, TX, United States" -> "Austin". Remote/Hybrid markers are not cities. */
export function cityFromLocationText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const first = text
    .replace(/\((?:remote|hybrid|on-?site)\)/gi, '')
    .split(/[,;·|]| - /)[0]
    ?.trim();
  if (!first || detectWorkType(first) || /^(united states|usa|us)$/i.test(first)) return undefined;
  return first;
}

function yearlySalary(baseSalary: unknown): number | undefined {
  const bs = asArray(baseSalary as Json | Json[])[0];
  if (bs == null) return undefined;
  if (typeof bs === 'number') return bs > 0 ? bs : undefined;
  if (typeof bs !== 'object') return undefined;
  // Salary is a dollar column; pay in another currency goes to Notes only.
  const currency = clean(bs.currency)?.toUpperCase();
  if (currency && currency !== 'USD') return undefined;
  const value = bs.value as unknown;
  let unit = String(bs.unitText ?? '');
  let n: number | undefined;
  if (typeof value === 'number' || typeof value === 'string') n = Number(value);
  else if (value && typeof value === 'object') {
    const qv = value as Json;
    unit = String(qv.unitText ?? unit);
    n = Number(qv.minValue ?? qv.value ?? qv.maxValue);
  }
  if (n === undefined || !Number.isFinite(n) || n <= 0) return undefined;
  if (unit && !/^year/i.test(unit)) return undefined;
  // No unit: 25 is an hourly rate, not a yearly salary.
  if (!unit && n < PAY_RANGE.year[0]) return undefined;
  return Math.round(n * 100) / 100;
}

export type PayUnit = 'hour' | 'day' | 'week' | 'month' | 'year';

export interface Pay {
  min: number;
  max?: number;
  unit: PayUnit;
  /** ISO code; undefined or USD prints as "$". */
  currency?: string;
}

const UNIT_WORDS: [PayUnit, RegExp][] = [
  ['hour', /^(hour|hr|hourly)$/i],
  ['day', /^(day|daily)$/i],
  ['week', /^(week|wk|weekly)$/i],
  ['month', /^(month|mo|monthly)$/i],
  ['year', /^(year|yr|annum|annual|annually|yearly)$/i],
];
const payUnit = (s: string): PayUnit | undefined => UNIT_WORDS.find(([, re]) => re.test(s))?.[0];

/** Plausible amounts only, so "$5/month" app fees or "$2B raised" don't count as pay. */
const PAY_RANGE: Record<PayUnit, [number, number]> = {
  hour: [7, 500],
  day: [50, 5_000],
  week: [200, 20_000],
  month: [800, 100_000],
  year: [10_000, 2_000_000],
};
const plausible = (p: Pay) => {
  const [lo, hi] = PAY_RANGE[p.unit];
  return p.min >= lo && p.min <= hi && (p.max === undefined || (p.max >= p.min && p.max <= hi));
};

/** "$24–$28/hour", "$95,000–$120,000/year", "EUR 50,000/year". */
export function formatPay(p: Pay): string {
  const money = (n: number) => {
    const s = n.toLocaleString('en-US', {
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return !p.currency || p.currency === 'USD' ? `$${s}` : `${p.currency} ${s}`;
  };
  const range =
    p.max !== undefined && p.max !== p.min ? `${money(p.min)}–${money(p.max)}` : money(p.min);
  return `${range}/${p.unit}`;
}

/** JSON-LD baseSalary in any unit (hourly too), for Notes. */
function payFromBaseSalary(baseSalary: unknown): Pay | undefined {
  const bs = asArray(baseSalary as Json | Json[])[0];
  if (bs == null || typeof bs !== 'object') return undefined;
  const value = bs.value as unknown;
  let unitText = String(bs.unitText ?? '');
  let min: number;
  let max: number | undefined;
  if (typeof value === 'number' || typeof value === 'string') min = Number(value);
  else if (value && typeof value === 'object') {
    const qv = value as Json;
    unitText = String(qv.unitText ?? unitText);
    min = Number(qv.minValue ?? qv.value ?? qv.maxValue);
    if (qv.maxValue !== undefined && qv.minValue !== undefined) max = Number(qv.maxValue);
  } else return undefined;
  const unit = payUnit(unitText) ?? (unitText ? undefined : 'year');
  if (!unit || !Number.isFinite(min) || (max !== undefined && !Number.isFinite(max)))
    return undefined;
  const currency = clean(bs.currency)?.toUpperCase();
  const pay: Pay = { min, max, unit, currency };
  return plausible(pay) ? pay : undefined;
}

const AMOUNT = String.raw`\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?([kK])?`;
const PAY_TEXT = new RegExp(
  `${AMOUNT}(?:\\s?\\/\\s?(?:hour|hr|year|yr))?(?:\\s*(?:-|–|—|to)\\s*${AMOUNT})?` +
    String.raw`(?:\s?(?:\/|per|an?)\s?(hour|hr|day|week|wk|month|mo|year|yr|annum)\b|\s(hourly|daily|weekly|monthly|annually|yearly)\b)`,
  'gi',
);

/** First plausible "$X(–$Y) per unit" in the page text. Needs a unit, so bare dollar amounts never count. */
export function payFromText(text: string): Pay | undefined {
  const num = (whole?: string, cents?: string, k?: string) =>
    whole === undefined
      ? undefined
      : Number(`${whole.replace(/,/g, '')}${cents ? `.${cents}` : ''}`) * (k ? 1000 : 1);
  for (const m of text.matchAll(PAY_TEXT)) {
    const unit = payUnit(m[7] ?? m[8] ?? '');
    const min = num(m[1], m[2], m[3]);
    if (!unit || min === undefined) continue;
    const pay: Pay = { min, max: num(m[4], m[5], m[6]), unit };
    if (plausible(pay)) return pay;
  }
  return undefined;
}

const EMPLOYMENT: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACTOR: 'Contract',
  TEMPORARY: 'Temporary',
  INTERN: 'Internship',
  PER_DIEM: 'Per diem',
  SEASONAL: 'Seasonal',
};

const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ');
const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Notes lines in the same order as Claude's: Pay, Benefits, Schedule. Empty lines are left out. */
export function buildNotes(parts: {
  pay?: Pay;
  benefits?: string;
  schedule?: string;
}): string | undefined {
  const lines = [
    parts.pay && `Pay: ${formatPay(parts.pay)}`,
    parts.benefits && `Benefits: ${parts.benefits}`,
    parts.schedule && `Schedule: ${parts.schedule}`,
  ].filter(Boolean);
  return lines.length ? lines.join('\n') : undefined;
}

/** Visible text of the page (scripts and styles skipped), capped for speed. */
export function pageText(doc: Document, limit = 60_000): string {
  const body = doc.body;
  if (!body) return '';
  const out: string[] = [];
  let size = 0;
  const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n && size < limit; n = walker.nextNode()) {
    const tag = n.parentElement?.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') continue;
    const t = n.textContent ?? '';
    if (t.trim()) {
      out.push(t);
      size += t.length;
    }
  }
  return out.join(' ').replace(/\s+/g, ' ').slice(0, limit);
}

const PAGE_CHROME =
  'nav, header, footer, aside, menu, [role="navigation"], [role="menu"], [role="listbox"]';

/** Bullet points in the page's text: not menus, lists of links or controls. */
export function bulletPoints(doc: Document, limit = 60): string[] {
  const out = new Set<string>();
  for (const li of doc.querySelectorAll('li')) {
    if (out.size >= limit) break;
    if (li.closest(PAGE_CHROME) || li.querySelector('li, a, button, input, select, img')) continue;
    const text = clean(li.textContent)?.replace(/[.;,]$/, '');
    if (text && text.length >= 12 && text.length <= 160) out.add(text);
  }
  return [...out];
}

interface LdResult extends Partial<ExtractedJob> {
  companyUrl?: string;
  pay?: Pay;
  benefits?: string;
  schedule?: string;
}

function fromJsonLd(doc: Document): LdResult {
  const posting = jsonLdNodes(doc).find((n) => hasType(n, 'JobPosting'));
  if (!posting) return {};
  const org = asArray(posting.hiringOrganization as Json | Json[])[0] ?? {};
  const locations = asArray(posting.jobLocation as Json | Json[]);
  const address = asArray((locations[0]?.address ?? {}) as Json | Json[])[0] ?? {};
  const city =
    clean(address.addressLocality) ??
    cityFromLocationText(clean(locations[0]?.name) ?? clean(address.streetAddress));
  const locType = asArray(posting.jobLocationType as string | string[]).join(' ');
  const workType =
    (/telecommute/i.test(locType) ? 'Remote' : undefined) ??
    detectWorkType(clean(posting.title)) ??
    detectWorkType(clean(locations[0]?.name));
  const sameAs = asArray(org.sameAs as string | string[])[0];
  const locationHints = locations.slice(0, 3).flatMap((loc) => {
    const addr = asArray((loc?.address ?? {}) as Json | Json[])[0] ?? {};
    const country = addr.addressCountry as unknown;
    const place = [clean(addr.addressLocality), clean(addr.addressRegion)]
      .filter(Boolean)
      .join(', ');
    return [
      clean(loc?.name),
      place,
      clean(addr.addressRegion),
      clean(typeof country === 'object' && country ? (country as Json).name : country),
    ].filter((h): h is string => !!h);
  });
  const employment = asArray(posting.employmentType as string | string[])
    .map((t) =>
      typeof t === 'string' ? (EMPLOYMENT[t.toUpperCase().replace(/[\s-]/g, '_')] ?? '') : '',
    )
    .filter(Boolean);
  const hours = clean(
    typeof posting.workHours === 'string' ? stripTags(posting.workHours) : undefined,
  );
  const benefits = clean(
    typeof posting.jobBenefits === 'string' ? stripTags(posting.jobBenefits) : undefined,
  );
  return {
    locationHints,
    pay: payFromBaseSalary(posting.baseSalary),
    benefits: benefits && cap(benefits, 200),
    schedule:
      [...new Set(employment)].concat(hours ? [cap(hours, 120)] : []).join(', ') || undefined,
    company:
      clean(org.name) ??
      clean(
        typeof posting.hiringOrganization === 'string' ? posting.hiringOrganization : undefined,
      ),
    role: clean(posting.title),
    city,
    workType,
    salary: yearlySalary(posting.baseSalary),
    companyUrl: clean(org.url) ?? clean(sameAs),
  };
}

const BLOCK_TAGS = /^(P|DIV|LI|SPAN|SECTION|HEADER|UL|OL|TABLE|TR|TD|DL|DT|DD|H[1-6])$/;
const isLeaf = (el: Element) => ![...el.children].some((c) => BLOCK_TAGS.test(c.tagName));
/** A sentence boundary ("Seattle. This role …"), so prose isn't mistaken for a header line. */
const SENTENCE = /[a-z]{2}[.!?]\s+[A-Z]/;
const SEPARATORS = /\s*(?:[·•|]|\s[-–—]\s)\s*/;

/** Text blocks right under the job title (up to the next heading), the usual "Company · City · Remote" line. */
function headerLines(doc: Document): string[] {
  const h1 = doc.querySelector('h1');
  if (!h1) return [];
  const out: string[] = [];
  const walker = doc.createTreeWalker(doc.body ?? doc, 1 /* NodeFilter.SHOW_ELEMENT */);
  walker.currentNode = h1;
  let seen = 0;
  for (
    let n = walker.nextNode() as Element | null;
    n && seen < 40;
    n = walker.nextNode() as Element | null
  ) {
    if (h1.contains(n)) continue;
    seen++;
    if (/^H[2-6]$/.test(n.tagName)) break;
    if (!BLOCK_TAGS.test(n.tagName) || !isLeaf(n)) continue;
    const t = clean(n.textContent);
    if (!t || t.length > 160 || SENTENCE.test(t)) continue;
    out.push(t);
    if (out.length >= 6) break;
  }
  return out;
}

/** "Location: Remote (United States)" lines anywhere in the first part of the page. */
function locationLines(doc: Document): string[] {
  const out: string[] = [];
  const els = doc.body?.querySelectorAll('p, li, div, span, dd, td') ?? [];
  for (let i = 0; i < els.length && i < 600; i++) {
    const el = els[i]!;
    if (!isLeaf(el)) continue;
    const t = clean(el.textContent);
    const m = t && t.length <= 120 ? t.match(/^(?:job\s+)?locations?\s*:\s*(.+)$/i) : null;
    if (m) out.push(m[1]!);
  }
  return out;
}

const CLIENT_RE =
  /\b(?:on behalf of (?:our|a|an|its) client|[Oo]ur client)\s*[,:]?\s+((?:[A-Z][\w&'.-]*)(?:\s+(?:[A-Z][\w&'.-]*|&|of|and)){0,4})/;

/**
 * Reads the visible page around the job title when structured data is missing:
 * city ("City, ST"), work type and the company as written in the header line, plus
 * agency posts ("on behalf of our client, Contoso Health").
 */
function fromBody(
  doc: Document,
): Partial<ExtractedJob> & { headerCompany?: string; client?: string } {
  const header = headerLines(doc);
  const locations = locationLines(doc);
  const out: Partial<ExtractedJob> & { headerCompany?: string; client?: string } = {
    locationHints: [...locations, ...header],
  };

  for (const line of [...locations, ...header]) {
    const segments = line.split(SEPARATORS);
    for (const [i, seg] of segments.entries()) {
      const city = cityFromStateText(seg);
      if (city && !out.city) {
        out.city = city;
        // The segment before the city is usually the company ("Northwind Labs · El Segundo, CA").
        if (i > 0 && !out.headerCompany) out.headerCompany = segments[i - 1]!.trim();
      }
    }
    out.workType ??= detectWorkType(line);
  }
  if (!out.headerCompany) {
    // "Fabrikam Inc. · On-site" with no city: still offer the first segment as the company.
    const first = header
      .find((l) => SEPARATORS.test(l))
      ?.split(SEPARATORS)[0]
      ?.trim();
    if (first && first.split(/\s+/).length <= 5) out.headerCompany = first;
  }

  // An agency post names "our client" followed by a capitalized name, or says "on behalf of a client".
  const text = pageText(doc, 20_000);
  const client = text
    .match(CLIENT_RE)?.[1]
    ?.replace(/[.,]+$/, '')
    .trim();
  if (client) out.client = client;
  if (client || /\bon behalf of (?:our|a|an|its) client\b/i.test(text)) out.agency = '';
  return out;
}

const text = (doc: Document, ...selectors: string[]): string | undefined => {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const t = clean(el?.textContent);
    if (t) return t;
  }
  return undefined;
};

/** Small, best-effort selectors for job boards whose pages lack JSON-LD (logged-in LinkedIn, Indeed). */
function fromDom(doc: Document, host: string): Partial<ExtractedJob> {
  if (host.endsWith('linkedin.com')) {
    const loc = text(
      doc,
      '.job-details-jobs-unified-top-card__primary-description-container .tvm__text',
      '.job-details-jobs-unified-top-card__bullet',
      '.topcard__flavor--bullet',
    );
    const workType = detectWorkType(
      text(
        doc,
        '.job-details-preferences-and-skills',
        '.job-details-jobs-unified-top-card__job-insight',
      ),
    );
    return {
      role: text(
        doc,
        '.job-details-jobs-unified-top-card__job-title h1',
        '.job-details-jobs-unified-top-card__job-title',
        '.top-card-layout__title',
        'h1.topcard__title',
      ),
      company: text(
        doc,
        '.job-details-jobs-unified-top-card__company-name a',
        '.job-details-jobs-unified-top-card__company-name',
        '.topcard__org-name-link',
      ),
      city: cityFromLocationText(loc),
      locationHints: loc ? [loc] : [],
      workType: workType ?? detectWorkType(loc),
    };
  }
  if (host.endsWith('indeed.com')) {
    const loc = text(
      doc,
      '[data-testid="inlineHeader-companyLocation"]',
      '[data-testid="job-location"]',
    );
    return {
      role: text(
        doc,
        '[data-testid="jobsearch-JobInfoHeader-title"]',
        'h1.jobsearch-JobInfoHeader-title',
      ),
      company: text(doc, '[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]'),
      city: cityFromLocationText(loc),
      locationHints: loc ? [loc] : [],
      workType: detectWorkType(loc),
    };
  }
  return {};
}

const meta = (doc: Document, key: string): string | undefined => {
  const el =
    doc.querySelector(`meta[property="${key}"]`) ?? doc.querySelector(`meta[name="${key}"]`);
  return clean(el?.getAttribute('content'));
};

const BOARD_SUFFIX =
  /\s*[|\-–—]\s*(linkedin|indeed(\.com)?|glassdoor|handshake|careers?|jobs?|job board|ziprecruiter)\s*$/i;

/**
 * Splits a page title into role/company using common job-site title formats:
 *   "Acme hiring Software Engineer in Austin, TX | LinkedIn"
 *   "Job Application for Software Engineer at Acme"
 *   "Software Engineer @ Acme"
 *   "Software Engineer - Acme - Austin, TX - Indeed.com"
 *   "Acme - Software Engineer" (Lever)
 *   "Software Engineer | Acme"
 */
export function parseTitle(
  rawTitle: string,
  opts: { host?: string; siteName?: string } = {},
): Partial<ExtractedJob> {
  let t = clean(rawTitle) ?? '';
  t = t.replace(/^\(\d+\)\s*/, ''); // LinkedIn unread count
  for (let i = 0; i < 2; i++) t = t.replace(BOARD_SUFFIX, '').trim();
  t = t.replace(/^job application for\s+/i, '');
  if (!t) return {};

  let m = t.match(/^(.+?) hiring (.+?)(?: in (.+))?$/i);
  if (m)
    return {
      company: m[1]!.trim(),
      role: m[2]!.trim(),
      city: cityFromLocationText(m[3]),
      locationHints: m[3] ? [m[3].trim()] : [],
    };

  m = t.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (m) return { role: m[1]!.trim(), company: m[2]!.trim() };

  const parts = t
    .split(/\s+[|\-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const [first = '', second = ''] = parts;
  if (parts.length >= 3) {
    return { role: first, company: second, city: cityFromLocationText(parts.slice(2).join(', ')) };
  }
  if (parts.length === 2) {
    const site = opts.siteName?.toLowerCase();
    if (site && first.toLowerCase() === site) return { company: first, role: second };
    if (site && second.toLowerCase() === site) return { role: first, company: second };
    if (opts.host?.endsWith('lever.co')) return { company: first, role: second };
    return { role: first, company: second };
  }
  return { role: t };
}

/** ATS hosts where the first path segment is the company slug (e.g. jobs.lever.co/acme/...). */
const PATH_SLUG_HOSTS =
  /^(boards|job-boards)\.greenhouse\.io$|^jobs\.lever\.co$|^jobs\.ashbyhq\.com$|^jobs\.smartrecruiters\.com$|^apply\.workable\.com$|^jobs\.jobvite\.com$|^ats\.rippling\.com$/;

/** ATS hosts where the subdomain is the company slug (e.g. acme.breezy.hr). */
const SUBDOMAIN_SLUG_HOSTS =
  /^([^.]+)\.(?:wd\d+\.myworkdayjobs\.com|breezy\.hr|teamtailor\.com|applytojob\.com|bamboohr\.com|icims\.com)$/;

const GENERIC_SLUGS = /^(www|jobs|careers|career|apply|app|embed|en|us|en-us|j|o|p)$/i;

/** Last-resort company name from the ATS URL: "acme-robotics" -> "Acme Robotics". */
export function companyFromAtsUrl(url: URL): string | undefined {
  const pretty = (s: string) =>
    s
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  const host = url.hostname.toLowerCase();

  if (/greenhouse\.io$/.test(host) && url.searchParams.get('for'))
    return pretty(url.searchParams.get('for')!); // boards.greenhouse.io/embed/job_app?for=acme

  if (PATH_SLUG_HOSTS.test(host)) {
    const seg = url.pathname.split('/').filter(Boolean)[0];
    if (seg && !GENERIC_SLUGS.test(seg)) return pretty(decodeURIComponent(seg));
  }

  const sub = host.match(SUBDOMAIN_SLUG_HOSTS)?.[1]?.replace(/^careers?-|-careers?$/i, '');
  if (sub && !GENERIC_SLUGS.test(sub)) return pretty(sub);
  return undefined;
}

/**
 * Reads job details from a page: JSON-LD JobPosting first, then a few site
 * selectors, then meta tags and the <title>. Earlier layers win per field.
 */
export function extractFromDocument(doc: Document, pageUrl: string): ExtractedJob {
  let url: URL | null = null;
  try {
    url = new URL(pageUrl);
  } catch {
    url = null;
  }
  const host = url?.hostname.toLowerCase() ?? '';
  const result: ExtractedJob = { via: [] };

  const hints: string[] = [];
  const merge = (layer: ExtractedJob['via'][number], part: Partial<ExtractedJob>) => {
    hints.push(...(part.locationHints ?? []));
    let used = false;
    for (const key of ['company', 'role', 'city', 'workType', 'salary'] as const) {
      if (result[key] === undefined && part[key] !== undefined) {
        (result as unknown as Record<string, unknown>)[key] = part[key];
        used = true;
      }
    }
    if (used) result.via.push(layer);
  };

  const ld = fromJsonLd(doc);
  merge('jsonld', ld);
  merge('dom', fromDom(doc, host));
  const body = fromBody(doc);
  merge('body', { city: body.city, workType: body.workType, locationHints: body.locationHints });

  const siteName = meta(doc, 'og:site_name');
  const ogTitle = meta(doc, 'og:title');
  if (ogTitle) merge('meta', parseTitle(ogTitle, { host, siteName }));
  if (
    siteName &&
    !/linkedin|indeed|glassdoor|handshake|greenhouse|lever|workday|ashby/i.test(siteName)
  )
    merge('meta', { company: siteName });

  const docTitle = clean(doc.title);
  if (docTitle) merge('title', parseTitle(docTitle, { host, siteName }));

  if (url && result.company === undefined) {
    const fromPath = companyFromAtsUrl(url);
    if (fromPath) merge('title', { company: fromPath });
  }

  // "Data Analyst (Remote)" -> role "Data Analyst", work type Remote.
  const tagged = result.role?.match(
    /\s*(?:[([]\s*(remote|hybrid|on-?site)\s*[)\]]|\s[-–—|]\s*(remote|hybrid|on-?site))\s*$/i,
  );
  if (tagged && result.role) {
    const role = result.role.slice(0, tagged.index).trim();
    if (role) result.role = role;
    result.workType ??= detectWorkType(tagged[1] ?? tagged[2]);
  }
  // "Fabrikam Careers" (from a careers-site title) -> "Fabrikam".
  if (result.company) {
    const company = result.company.replace(/\s+(careers?|jobs|career site|job board)$/i, '').trim();
    if (company) result.company = company;
  }
  // The header line's fuller name ("Fabrikam Inc.") wins when it starts with the name we have.
  if (
    result.company &&
    body.headerCompany &&
    !result.via.includes('jsonld') &&
    body.headerCompany.toLowerCase().startsWith(result.company.toLowerCase()) &&
    body.headerCompany.length <= result.company.length + 12
  )
    result.company = body.headerCompany;
  // Agency posts: the client is the company; the agency's own name is kept aside.
  if (body.agency !== undefined) {
    result.agency = result.company && result.company !== body.client ? result.company : '';
    if (body.client) {
      result.company = body.client;
      if (!result.via.includes('body')) result.via.push('body');
    }
  }

  // Pay from the page text when there's no structured salary. A yearly figure also fills
  // Salary; hourly and monthly pay only go into Notes.
  const textPay = ld.pay ? undefined : payFromText(pageText(doc));
  if (textPay?.unit === 'year' && (!textPay.currency || textPay.currency === 'USD'))
    merge('text', { salary: textPay.min });
  const notes = buildNotes({
    pay: ld.pay ?? textPay,
    benefits: ld.benefits,
    schedule: ld.schedule,
  });
  if (notes) result.notes = notes;
  const bullets = bulletPoints(doc);
  if (bullets.length) result.bullets = bullets;

  const locationHints = [
    ...new Set(hints.map((h) => h.trim()).filter((h) => h && h.length <= 160)),
  ].slice(0, 12);
  if (locationHints.length) result.locationHints = locationHints;

  const website = websiteFrom(pageUrl, ld.companyUrl);
  if (website) result.website = website;
  return result;
}
