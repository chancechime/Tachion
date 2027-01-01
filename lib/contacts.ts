import { addDays } from './dates';
import { columnScore } from './fields';
import { propertyValue } from './map';
import { matchOption, optionKey, type NormalizedSchema } from './schema';

/** Someone to contact about a logged job, saved to the contacts database. */
export interface ContactValues {
  name: string;
  jobTitle: string;
  company: string;
  linkedin: string;
  email: string;
  type: string;
  status: string;
  sentOn: string;
  followUp: string;
}

export type ContactKey = keyof ContactValues;

export const EMPTY_CONTACT: ContactValues = {
  name: '',
  jobTitle: '',
  company: '',
  linkedin: '',
  email: '',
  type: '',
  status: '',
  sentOn: '',
  followUp: '',
};

/** Days between sending a message and following up. */
export const OUTREACH_FOLLOW_UP_DAYS = 7;
/** Status a new contact starts with, when the database has it. */
export const DEFAULT_CONTACT_STATUS = 'To contact';

/** Column types and names (lowercase words) for each value, most specific first. */
const CONTACT_FIELDS: { key: ContactKey; types: string[]; synonyms: string[] }[] = [
  { key: 'name', types: ['title'], synonyms: [] },
  { key: 'followUp', types: ['date'], synonyms: ['follow up on', 'follow up', 'reminder'] },
  { key: 'sentOn', types: ['date'], synonyms: ['sent on', 'sent', 'contacted', 'contacted on'] },
  { key: 'linkedin', types: ['url', 'rich_text'], synonyms: ['linkedin', 'profile', 'url'] },
  { key: 'email', types: ['email', 'rich_text'], synonyms: ['email', 'e mail'] },
  { key: 'jobTitle', types: ['rich_text'], synonyms: ['job title', 'title', 'role', 'position'] },
  { key: 'company', types: ['rich_text', 'select'], synonyms: ['company', 'employer'] },
  { key: 'type', types: ['select'], synonyms: ['type', 'relationship', 'category'] },
  { key: 'status', types: ['status', 'select'], synonyms: ['status', 'stage'] },
];

/** Value -> exact column name, plus the relation column that links to the tracker. */
export type ContactColumns = Partial<Record<ContactKey | 'application', string>>;

const bareId = (id: string) => id.replace(/-/g, '').toLowerCase();

/** Finds the contacts database's columns by type and name, and its relation to this tracker. */
export function contactColumns(schema: NormalizedSchema, trackerId: string): ContactColumns {
  const cols: ContactColumns = {};
  const used = new Set<string>();
  for (const { key, types, synonyms } of CONTACT_FIELDS) {
    let bestScore = 0;
    for (const [name, prop] of Object.entries(schema.properties)) {
      if (used.has(name) || !types.includes(prop.type)) continue;
      const s = key === 'name' ? 3 : columnScore(name, synonyms);
      if (s > bestScore) {
        cols[key] = name;
        bestScore = s;
      }
    }
    if (cols[key]) used.add(cols[key]);
  }
  const link = Object.entries(schema.properties).find(
    ([, p]) => p.relatedTo && bareId(p.relatedTo) === bareId(trackerId),
  );
  if (link) cols.application = link[0];
  return cols;
}

/** Databases the tracker links to (its relation columns), first in the list. */
export function linkedFirst<T extends { id: string }>(dbs: T[], tracker: NormalizedSchema | null) {
  const ids = new Set(
    Object.values(tracker?.properties ?? {}).flatMap((p) =>
      p.relatedTo ? bareId(p.relatedTo) : [],
    ),
  );
  const linked = dbs.filter((d) => ids.has(bareId(d.id)));
  return { linked, sorted: [...linked, ...dbs.filter((d) => !linked.includes(d))] };
}

/** The contacts database someone already uses: linked to the tracker and named like one. */
export function findContactsDb<T extends { id: string; title: string }>(
  dbs: T[],
  tracker: NormalizedSchema | null,
): T | undefined {
  const named = linkedFirst(dbs, tracker).linked.filter((d) =>
    /contact|people|person|outreach|network|recruiter|referral/i.test(d.title),
  );
  return named.length === 1 ? named[0] : undefined;
}

/** Contact values -> Notion `properties`, linked to the job's row. Empty values are left out. */
export function toContactProperties(
  v: ContactValues,
  schema: NormalizedSchema,
  trackerId: string,
  applicationId: string,
): Record<string, unknown> {
  const cols = contactColumns(schema, trackerId);
  const values = { ...v, linkedin: cleanProfileUrl(v.linkedin) ?? '' };
  const props: Record<string, unknown> = {};
  for (const { key } of CONTACT_FIELDS) {
    const col = cols[key];
    if (!col) continue;
    const value = propertyValue(schema.properties[col]!.type, [values[key]]);
    if (value !== undefined) props[col] = value;
  }
  if (cols.application) props[cols.application] = { relation: [{ id: applicationId }] };
  return props;
}

export function validateContact(v: ContactValues): string | null {
  if (!v.name.trim()) return 'Name is required.';
  if (cleanProfileUrl(v.linkedin) === null)
    return 'LinkedIn needs a profile link, or just its ending, like anaruiz.';
  return null;
}

const followUpFor = (sentOn: string) => (sentOn ? addDays(sentOn, OUTREACH_FOLLOW_UP_DAYS) : '');

/** Sets the sent date and moves the follow-up along, unless the user set the follow-up. */
export function applySentOn(v: ContactValues, sentOn: string): ContactValues {
  const auto = !v.followUp || v.followUp === followUpFor(v.sentOn);
  return { ...v, sentOn, followUp: auto ? followUpFor(sentOn) : v.followUp };
}

/** "Sent" dates the message today; going back to an unsent status clears the sent date. */
export function applyStatus(v: ContactValues, status: string, today: string): ContactValues {
  const next = { ...v, status };
  const key = optionKey(status);
  if (key === 'sent' && !v.sentOn) return applySentOn(next, today);
  if ((key === 'to contact' || key === 'drafted') && v.sentOn) return applySentOn(next, '');
  return next;
}

const HANDLE = /^(?:@|\/?in\/)?([\p{L}\p{N}%-]{3,100})\/?$/u;

/**
 * A profile link from a link or just its ending: "anaruiz", "@anaruiz" and "in/anaruiz" become
 * https://www.linkedin.com/in/anaruiz. LinkedIn links lose their tracking; other sites' links
 * stay. Null when it's neither. Nothing is looked up, so the profile may not exist.
 */
export function cleanProfileUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return '';
  const handle = text.match(HANDLE)?.[1];
  if (handle) return `https://www.linkedin.com/in/${handle}`;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (/\s/.test(text) || url.username || !url.hostname.includes('.')) return null;
    if (/(^|\.)linkedin\.com$/.test(url.hostname)) {
      const profile = url.pathname.match(/^\/in\/([^/]+)/)?.[1];
      return `https://www.linkedin.com${profile ? `/in/${profile}` : url.pathname}`;
    }
    return url.href;
  } catch {
    return null;
  }
}

const EMAIL = /[^\s<>()|,;]+@[^\s<>()|,;]+\.[^\s<>()|,;]+/;
const PROFILE = /(?:https?:\/\/)?(?:[a-z]+\.)?linkedin\.com\/in\/[^\s<>()|,;]+/i;
/** Notes to yourself in the Contact field, not people. */
const NOT_A_NAME = /^(?:ask|call|email|via|hr|n\/?a|none|tbd|unknown)\b/i;

/**
 * What a job's Contact text says about the person: "Ana Ruiz, recruiter, ana@wingtip.com". The
 * first part is the name; a part named like one of `types` is the type, any other the job title.
 */
export function contactFromText(text: string, types: string[] = []): Partial<ContactValues> {
  const out: Partial<ContactValues> = {};
  const take = (pattern: RegExp) => {
    const found = text.match(pattern)?.[0];
    if (found) text = text.replace(found, ',');
    return found;
  };
  const linkedin = cleanProfileUrl(take(PROFILE) ?? '');
  if (linkedin) out.linkedin = linkedin;
  const email = take(EMAIL);
  if (email) out.email = email;

  const parts = text
    .split(/[,;·|<>()\n]|\s[-–—]\s/)
    .map((p) => p.trim())
    .filter(Boolean);
  const titles: string[] = [];
  parts.forEach((part, i) => {
    const type = matchOption(types, part);
    if (type && !out.type) out.type = type;
    else if (i > 0) titles.push(part);
    else if (!NOT_A_NAME.test(part)) out.name = part;
  });
  if (titles.length && out.name) out.jobTitle = titles.join(', ');
  return out;
}
