import type { FieldKey, FieldMap } from './fields';
import type { NormalizedSchema } from './schema';

export interface FormValues {
  company: string;
  roles: string[];
  link: string;
  website: string;
  dateApplied: string;
  stage: string;
  source: string;
  workType: string;
  cities: string[];
  salary: string;
  base: string;
  tier: string;
  followUp: string;
  contact: string;
  notes: string;
}

export const EMPTY_FORM: FormValues = {
  company: '',
  roles: [],
  link: '',
  website: '',
  dateApplied: '',
  stage: '',
  source: '',
  workType: '',
  cities: [],
  salary: '',
  base: '',
  tier: '',
  followUp: '',
  contact: '',
  notes: '',
};

const RICH_TEXT_CHUNK = 2000;

/** Notion caps each rich_text item at 2000 characters, so long text is split into several. */
export function richText(text: string): { type: 'text'; text: { content: string } }[] {
  const out: { type: 'text'; text: { content: string } }[] = [];
  for (let i = 0; i < text.length; i += RICH_TEXT_CHUNK) {
    out.push({ type: 'text', text: { content: text.slice(i, i + RICH_TEXT_CHUNK) } });
  }
  return out;
}

/** Notion option names cannot contain commas. Existing names are left as they are. */
export function cleanOptionName(name: string): string {
  return name.replace(/,/g, ' ').replace(/\s{2,}/g, ' ');
}

/** "$85,000", "85k", "85000.50" -> number. Ranges use the first number. */
export function parseSalary(input: string): number | null {
  const m = input.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kK])?/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Formats salary text as dollars, with cents only when there are some ("95000" -> "$95,000"). Leaves unparseable text as typed. */
export function formatSalary(input: string): string {
  if (!input.trim()) return '';
  const n = parseSalary(input);
  if (n === null) return input;
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function uniq(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!v || !v.trim() || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/** Column types to assume when the schema isn't known yet (the author's tracker). */
const FALLBACK_TYPES: Record<FieldKey, string> = {
  company: 'title',
  role: 'multi_select',
  link: 'url',
  website: 'rich_text',
  dateApplied: 'date',
  stage: 'status',
  source: 'select',
  workType: 'multi_select',
  city: 'multi_select',
  salary: 'number',
  base: 'select',
  tier: 'select',
  followUp: 'date',
  contact: 'rich_text',
  notes: 'rich_text',
};

/** One column's payload for its type; undefined leaves the column out. */
export function propertyValue(type: string, values: string[]): unknown {
  const vals = values.map((v) => v.trim()).filter(Boolean);
  switch (type) {
    case 'title':
      return { title: richText(vals.join(', ')) };
    case 'rich_text':
      return vals.length ? { rich_text: richText(vals.join(', ')) } : undefined;
    case 'url':
      return vals[0] ? { url: vals[0] } : undefined;
    case 'email':
      return vals[0] ? { email: vals[0] } : undefined;
    case 'phone_number':
      return vals[0] ? { phone_number: vals[0] } : undefined;
    case 'date':
      return vals[0] ? { date: { start: vals[0] } } : undefined;
    case 'number': {
      const n = vals[0] ? parseSalary(vals[0]) : null;
      return n === null ? undefined : { number: n };
    }
    // Option names keep their exact spelling (trailing spaces included); only commas go.
    case 'select':
    case 'status': {
      const name = values.find((v) => v.trim());
      return name ? { [type]: { name: cleanOptionName(name) } } : undefined;
    }
    case 'multi_select': {
      const names = uniq(values.map(cleanOptionName));
      return names.length ? { multi_select: names.map((name) => ({ name })) } : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * Form values -> Notion `properties` payload, using the user's field map. Each value is written
 * in the shape its column's type needs (select or status, url or text, one column for work type
 * and city or two). Empty and unmapped fields are left out; so are columns the schema no longer has.
 */
export function toNotionProperties(
  v: FormValues,
  map: FieldMap,
  schema: NormalizedSchema | null,
): Record<string, unknown> {
  const byColumn = new Map<string, { key: FieldKey; values: string[] }>();
  const add = (key: FieldKey, values: string[]) => {
    const col = map[key];
    if (!col) return;
    const entry = byColumn.get(col);
    if (entry) entry.values.push(...values);
    else byColumn.set(col, { key, values: [...values] });
  };

  add('company', [v.company]);
  add('role', v.roles);
  add('link', [v.link]);
  add('website', [v.website]);
  add('dateApplied', [v.dateApplied]);
  add('stage', [v.stage]);
  add('source', [v.source]);
  add('workType', [v.workType]);
  add('city', v.cities);
  add('salary', [v.salary]);
  add('base', [v.base]);
  add('tier', [v.tier]);
  add('followUp', [v.followUp]);
  add('contact', [v.contact]);
  add('notes', [v.notes]);

  const props: Record<string, unknown> = {};
  for (const [col, { key, values }] of byColumn) {
    const known = schema?.properties[col];
    if (schema && !known) continue;
    const value = propertyValue(known?.type ?? FALLBACK_TYPES[key], values);
    if (value !== undefined) props[col] = value;
  }
  return props;
}

/**
 * Payload that changes only the Stage column of a logged row. Throws unless `stage` is exactly
 * one of its options: Notion would add an unknown select option instead of refusing it.
 */
export function stageProperties(
  stage: string,
  map: FieldMap,
  schema: NormalizedSchema,
): Record<string, unknown> {
  const col = map.stage;
  const prop = col ? schema.properties[col] : undefined;
  if (!col || !prop || (prop.type !== 'status' && prop.type !== 'select'))
    throw new Error('Match Stage to a column in Tachion’s options first.');
  if (!prop.options.includes(stage))
    throw new Error(`“${stage.trim()}” isn’t an option in your Stage column.`);
  return { [col]: { [prop.type]: { name: stage } } };
}

/** Returns an error message if the form cannot be saved yet. */
export function validateForm(v: FormValues): string | null {
  if (!v.company.trim()) return 'Company is required.';
  if (!v.link.trim()) return 'Link is required.';
  return null;
}
