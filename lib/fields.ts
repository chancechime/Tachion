import { splitLocationOptions, WORK_TYPES, type NormalizedSchema } from './schema';

/**
 * Tachion's fields, and which column of the user's database each one is written to.
 * Column names are stored exactly as Notion returns them (trailing spaces included):
 * never trim them.
 */
export type FieldKey =
  | 'company'
  | 'role'
  | 'link'
  | 'website'
  | 'dateApplied'
  | 'stage'
  | 'source'
  | 'workType'
  | 'city'
  | 'salary'
  | 'base'
  | 'tier'
  | 'followUp'
  | 'contact'
  | 'notes';

/** Field -> exact column name. A missing key means the field isn't used. */
export type FieldMap = Partial<Record<FieldKey, string>>;

export interface FieldDef {
  key: FieldKey;
  label: string;
  /** Notion property types this field can be written to. */
  types: string[];
  required?: boolean;
  /** Column names that mean this field (compared as lowercase words). */
  synonyms: string[];
  /** Takes the full row in the form unless resized (otherwise half; see lib/tiles.ts). */
  wide?: boolean;
}

export const FIELDS: FieldDef[] = [
  {
    key: 'company',
    label: 'Company',
    types: ['title'],
    required: true,
    synonyms: ['company', 'employer', 'organization', 'organisation', 'company name', 'name'],
  },
  {
    key: 'link',
    label: 'Link',
    types: ['url'],
    required: true,
    synonyms: ['link', 'url', 'posting', 'job link', 'job url', 'posting link', 'listing'],
  },
  {
    key: 'role',
    label: 'Position/Role',
    types: ['multi_select', 'select', 'rich_text'],
    synonyms: ['position', 'role', 'job title', 'title', 'job', 'position role'],
    wide: true,
  },
  {
    key: 'workType',
    label: 'Work type',
    types: ['multi_select', 'select', 'rich_text'],
    synonyms: ['work type', 'workplace', 'work model', 'arrangement', 'remote', 'location type'],
    wide: true,
  },
  {
    key: 'city',
    label: 'City',
    types: ['multi_select', 'select', 'rich_text'],
    synonyms: ['location', 'city', 'cities', 'place'],
    wide: true,
  },
  {
    key: 'source',
    label: 'Source',
    types: ['select'],
    synonyms: ['source', 'found on', 'found via', 'channel', 'platform'],
  },
  {
    key: 'stage',
    label: 'Stage',
    types: ['status', 'select'],
    synonyms: ['stage', 'status', 'interview stage', 'application status', 'state'],
  },
  {
    key: 'base',
    // Which resume was sent. People call it Base, Resume, CV, Track…; the form shows the
    // column's own name. One resume for everything: leave it Not used.
    label: 'Resume version',
    types: ['select'],
    synonyms: [
      'base',
      'resume',
      'resumes',
      'resume version',
      'resume used',
      'resume variant',
      'resume type',
      'cv',
      'cv version',
      'variant',
      'track',
      'focus',
      'profile',
      'template',
    ],
  },
  {
    key: 'salary',
    label: 'Salary',
    types: ['number', 'rich_text'],
    synonyms: ['salary', 'pay', 'compensation', 'comp', 'wage'],
  },
  {
    key: 'tier',
    label: 'Tier',
    types: ['select'],
    synonyms: ['tier', 'priority', 'interest', 'excitement', 'rank'],
    wide: true,
  },
  {
    key: 'dateApplied',
    label: 'Date applied',
    types: ['date'],
    synonyms: ['date applied', 'applied', 'applied on', 'application date', 'date'],
  },
  {
    key: 'followUp',
    label: 'Follow-up',
    types: ['date'],
    synonyms: ['follow up', 'follow up date', 'next step', 'reminder'],
  },
  {
    key: 'website',
    label: 'Website',
    types: ['url', 'rich_text'],
    synonyms: ['website', 'company website', 'company site', 'site', 'domain'],
  },
  {
    key: 'contact',
    label: 'Contact',
    types: ['rich_text', 'email', 'phone_number'],
    synonyms: ['contact', 'recruiter', 'hiring manager', 'point of contact'],
  },
  {
    key: 'notes',
    label: 'Notes',
    types: ['rich_text'],
    synonyms: ['notes', 'note', 'comments', 'benefits', 'details', 'description'],
    wide: true,
  },
];

export const FIELD_BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<
  FieldKey,
  FieldDef
>;

/** Fields shown in the form below the company title, in the default order. */
export const DEFAULT_ORDER: FieldKey[] = [
  'role',
  'workType',
  'city',
  'source',
  'stage',
  'base',
  'salary',
  'tier',
  'dateApplied',
  'followUp',
  'website',
  'contact',
  'notes',
];

/** The user's order, with fields it doesn't know about appended (and unknown keys dropped). */
export function normalizeOrder(order: FieldKey[] | undefined): FieldKey[] {
  const known = (order ?? []).filter((k) => DEFAULT_ORDER.includes(k));
  return [...new Set([...known, ...DEFAULT_ORDER])];
}

/** Lowercase words only: "Position/Role" -> "position role", "Follow-up" -> "follow up". */
function words(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** How well a column name matches: 3 exact, 2 contains a synonym, 0 no match. */
export function columnScore(column: string, synonyms: string[]): number {
  const w = words(column);
  let best = 0;
  for (const syn of synonyms) {
    if (w === syn) return 3;
    if (new RegExp(`(^| )${syn}( |$)`).test(w)) best = 2;
  }
  return best;
}

/** Column names of the types this field accepts. */
export function columnsFor(key: FieldKey, schema: NormalizedSchema | null): string[] {
  if (!schema) return [];
  const types = FIELD_BY_KEY[key].types;
  return Object.entries(schema.properties)
    .filter(([, p]) => types.includes(p.type))
    .map(([name]) => name);
}

/**
 * Guesses the column for each field from its type and name. A column is used once, except that
 * work type may share the city column when that column already holds Remote/Hybrid/On-site
 * (one "Location" multi-select, as in the author's tracker).
 */
export function autoMap(schema: NormalizedSchema): FieldMap {
  const map: FieldMap = {};
  const used = new Set<string>();
  // Pick the specific fields first so generic words ("date", "name") don't take their columns.
  const order: FieldKey[] = [
    'company',
    'link',
    'dateApplied',
    'followUp',
    'stage',
    'source',
    'base',
    'tier',
    'salary',
    'workType',
    'city',
    'role',
    'website',
    'contact',
    'notes',
  ];
  for (const key of order) {
    const def = FIELD_BY_KEY[key];
    let best: string | undefined;
    let bestScore = 0;
    for (const col of columnsFor(key, schema)) {
      if (used.has(col)) continue;
      // There is only one title column: it is the company whatever its name.
      const s = key === 'company' ? 3 : columnScore(col, def.synonyms);
      if (s > bestScore) {
        best = col;
        bestScore = s;
      }
    }
    if (best) {
      map[key] = best;
      used.add(best);
    }
  }
  // No column of its own for work type: share the location column if it holds work types.
  if (!map.workType && map.city) {
    const { workTypes } = splitLocationOptions(schema.properties[map.city]?.options ?? []);
    if (workTypes.length) map.workType = map.city;
  }
  return map;
}

/** The stored map, or a guess when nothing was stored yet (first read of a database). */
export function resolveMap(map: FieldMap | undefined, schema: NormalizedSchema | null): FieldMap {
  if (map && Object.keys(map).length) return map;
  return schema ? autoMap(schema) : {};
}

/** Problems to show in the form and options: required fields unmapped, columns gone or retyped. */
export function mapProblems(map: FieldMap, schema: NormalizedSchema): string[] {
  const out: string[] = [];
  for (const def of FIELDS) {
    const col = map[def.key];
    if (!col) {
      if (def.required) out.push(`${def.label} isn’t matched to a column`);
      continue;
    }
    const prop = schema.properties[col];
    if (!prop) out.push(`${def.label}: column “${col.trim()}” is gone`);
    else if (!def.types.includes(prop.type))
      out.push(`${def.label}: column “${col.trim()}” is now a ${prop.type.replace('_', ' ')}`);
  }
  return out;
}

/** Options of the column a field is mapped to. */
export function fieldOptions(
  schema: NormalizedSchema | null,
  map: FieldMap,
  key: FieldKey,
): string[] {
  const col = map[key];
  return (col && schema?.properties[col]?.options) || [];
}

/** Notion's color of each option of a field's column; undefined when the schema has none. */
export function fieldColors(
  schema: NormalizedSchema | null,
  map: FieldMap,
  key: FieldKey,
): Record<string, string> | undefined {
  const col = map[key];
  return col ? schema?.properties[col]?.colors : undefined;
}

/** Notion's status groups of the Stage column; undefined for a select column or an old cache. */
export function stageGroups(schema: NormalizedSchema | null, map: FieldMap) {
  return map.stage ? schema?.properties[map.stage]?.groups : undefined;
}

/** The field is matched to a column that isn't in Notion any more. */
export function isColumnGone(
  schema: NormalizedSchema | null,
  map: FieldMap,
  key: FieldKey,
): boolean {
  const col = map[key];
  return !!col && !!schema && !schema.properties[col];
}

/**
 * Work types and cities to offer. When both fields share one column its options are split;
 * a separate work type column offers its own options; a text column offers the standard three.
 */
export function locationOptions(
  schema: NormalizedSchema | null,
  map: FieldMap,
): { workTypes: string[]; cities: string[] } {
  const cityOpts = fieldOptions(schema, map, 'city');
  if (map.workType && map.workType === map.city) return splitLocationOptions(cityOpts);
  const cities = splitLocationOptions(cityOpts).cities;
  if (!map.workType) return { workTypes: [], cities };
  const own = fieldOptions(schema, map, 'workType');
  return { workTypes: own.length ? own : WORK_TYPES, cities };
}

/**
 * The map without the fields the user ticked off: they are neither shown in the form nor saved.
 * Required fields (Company, Link) can't be ticked off.
 */
export function shownMap(map: FieldMap, hidden: FieldKey[] = []): FieldMap {
  const out: FieldMap = { ...map };
  for (const key of hidden) if (!FIELD_BY_KEY[key]?.required) delete out[key];
  return out;
}
