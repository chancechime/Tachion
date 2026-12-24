import { addDays } from './dates';
import { columnScore } from './fields';
import { propertyValue } from './map';
import { optionKey, type NormalizedSchema } from './schema';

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

/** Contact values -> Notion `properties`, linked to the job's row. Empty values are left out. */
export function toContactProperties(
  v: ContactValues,
  schema: NormalizedSchema,
  trackerId: string,
  applicationId: string,
): Record<string, unknown> {
  const cols = contactColumns(schema, trackerId);
  const values = { ...v, linkedin: cleanProfileUrl(v.linkedin) };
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
  return v.name.trim() ? null : 'Name is required.';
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

/** Adds a missing https:// and drops LinkedIn's tracking parameters. */
export function cleanProfileUrl(input: string): string {
  const text = input.trim();
  if (!text) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (/(^|\.)linkedin\.com$/.test(url.hostname)) {
      url.search = '';
      url.hash = '';
    }
    return url.href;
  } catch {
    return text;
  }
}
