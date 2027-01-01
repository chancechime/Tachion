import { baseFromTitle } from './base';
import { addDays } from './dates';
import type { ExtractedJob } from './extract';
import { EMPTY_FORM, formatSalary, type FormValues } from './map';
import { matchCityOption, resolveLocation, type CityList } from './places';
import { fieldOptions, locationOptions, type FieldMap } from './fields';
import { matchOption, type NormalizedSchema } from './schema';
import { normalizeLink, sourceFromHost, websiteFrom } from './url';

export interface PrefillInput {
  url: string;
  /** Company page around an embedded posting (see ExtractResult). */
  pageUrl?: string;
  job: ExtractedJob | null;
  /** Follow-up offset and the active database's defaults. */
  settings: {
    followUpDays: number;
    defaultTier: string;
    defaultBase: string;
    defaultStage: string;
  };
  schema: NormalizedSchema | null;
  /** The active database's field map (lib/fields.ts). */
  map: FieldMap;
  lastBase: string;
  today: string;
  /** Bundled city list (lib/cities.ts), loaded lazily by the form. */
  cityList?: CityList;
  /** IDs of the states, provinces and countries the user is looking in. */
  states?: string[];
}

/** Maps a value to the existing option with the same name (ignoring case/spacing), else keeps it. */
const toOption = (options: string[], v: string) => matchOption(options, v) ?? v;

/** Like toOption, but drops the value if no option matches (for select/status, which must exist). */
const existingOnly = (options: string[], v: string) =>
  options.length ? (matchOption(options, v) ?? '') : v;

/** Builds the initial form: defaults, then page-extracted values. */
export function buildInitialValues(input: PrefillInput): FormValues {
  const { url, pageUrl, job, settings, schema, map, lastBase, today, cityList, states } = input;
  const v: FormValues = { ...EMPTY_FORM, roles: [], cities: [] };

  v.link = normalizeLink(url);
  v.source = sourceFromHost(url);
  // A staffing agency's own site: Source is Agency (on LinkedIn/Indeed it stays the board).
  if (job?.agency !== undefined && v.source === 'Direct') v.source = 'Agency';
  // An embedded posting sits on the company's own site, so that domain comes first.
  v.website = (pageUrl ? websiteFrom(pageUrl) : '') || job?.website || websiteFrom(url);
  v.dateApplied = today;
  v.followUp = addDays(today, settings.followUpDays);
  v.stage = settings.defaultStage;
  v.tier = settings.defaultTier;
  // Base from the job title when a rule matches (lib/base.ts), else the last one used.
  const rolesForBase = job?.role ? [job.role] : [];
  v.base =
    baseFromTitle(rolesForBase, schema ? fieldOptions(schema, map, 'base') : undefined) ||
    lastBase ||
    settings.defaultBase;

  if (job) {
    v.company = job.company ?? '';
    if (job.role) v.roles = [job.role];
    const city = resolveLocation({
      hints: job.locationHints ?? [],
      city: job.city,
      options: locationOptions(schema, map).cities,
      list: cityList,
      states,
    });
    if (city) v.cities = [city];
    if (job.workType) v.workType = job.workType;
    if (job.salary) v.salary = formatSalary(String(job.salary));
    if (job.notes) v.notes = job.notes;
  }

  return reconcile(v, schema, map);
}

/**
 * Snaps values to the exact option names in the schema (trailing spaces included),
 * so "remote" becomes "Remote " and an existing role is reused instead of duplicated.
 * Keeps only the first role. Idempotent; safe to run again when a fresh schema arrives.
 */
export function reconcile(
  v: FormValues,
  schema: NormalizedSchema | null,
  map: FieldMap,
): FormValues {
  // One role per application (older drafts may hold several).
  if (v.roles.length > 1) v = { ...v, roles: v.roles.slice(0, 1) };
  if (!schema) return v;
  const { workTypes, cities } = locationOptions(schema, map);
  const opts = (key: Parameters<typeof fieldOptions>[2]) => fieldOptions(schema, map, key);
  // A select column takes new options (Notion adds them on save, and the form marks them
  // "new"); a status column can't, so its value must already exist.
  const pick = (key: 'stage' | 'source' | 'base', value: string) => {
    if (!value) return '';
    const col = map[key];
    const type = col ? schema.properties[col]?.type : undefined;
    return type === 'select' ? toOption(opts(key), value) : existingOnly(opts(key), value);
  };
  return {
    ...v,
    roles: v.roles.map((r) => toOption(opts('role'), r)),
    cities: v.cities.map((c) => matchCityOption(cities, c) ?? c),
    workType: v.workType ? existingOnly(workTypes, v.workType) : '',
    stage: pick('stage', v.stage),
    source: pick('source', v.source),
    // Tier is a row of buttons over the existing options, so a value must exist.
    tier: v.tier ? existingOnly(opts('tier'), v.tier) : '',
    base: pick('base', v.base),
  };
}
