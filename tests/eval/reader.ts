/** What the form would show for a page, using the extension's own prefill code. */
import cityList from '@/lib/data/us-cities.json';
import type { ExtractedJob } from '@/lib/extract';
import { autoMap } from '@/lib/fields';
import { parseSalary, type FormValues } from '@/lib/map';
import type { CityList } from '@/lib/places';
import { buildInitialValues } from '@/lib/prefill';
import type { NormalizedSchema } from '@/lib/schema';
import { BASE_OPTIONS } from './cases';
import type { Answer } from './score';

/** tests/eval/options.local.json, else options.json. */
export interface EvalOptions {
  roles?: string[];
  cities?: string[];
  /** Resume versions; the five standard ones when left out. */
  bases?: string[];
}

/** Stand-in for "the last Base you saved", which a page alone can't tell. */
export const LAST_BASE = 'GENERAL';

/** The author's tracker (column names and types) holding these option lists. */
export function evalSchema(options: EvalOptions): NormalizedSchema {
  const col = (type: string, opts: string[] = []) => ({ type, options: opts });
  return {
    dataSourceId: 'eval',
    title: 'Eval',
    fetchedAt: 0,
    properties: {
      'Company ': col('title'),
      'Position/Role': col('multi_select', options.roles),
      Link: col('url'),
      Website: col('rich_text'),
      'Date Applied ': col('date'),
      'Interview Stage ': col('status', ['Applied ']),
      Source: col('select', ['Feed', 'LinkedIn', 'Indeed', 'Handshake', 'Direct', 'Agency']),
      'Location ': col('multi_select', [
        'Hybrid ',
        'Remote ',
        'On-site ',
        ...(options.cities ?? []),
      ]),
      Salary: col('number'),
      Base: col('select', options.bases ?? BASE_OPTIONS),
      Tier: col('select', ['1 Want', '2 Reachable', '3 Stretch']),
      'Follow-up': col('date'),
      Contact: col('rich_text'),
      'Notes/ Comments/ Benefits': col('rich_text'),
    },
  };
}

/** The form's starting values. `lastBase` fills Base when no title rule matches; '' leaves it blank. */
export function formValues(
  job: ExtractedJob | null,
  url: string,
  options: EvalOptions,
  lastBase = '',
): FormValues {
  const schema = evalSchema(options);
  return buildInitialValues({
    url,
    job,
    settings: { followUpDays: 7, defaultTier: '', defaultBase: '', defaultStage: 'Applied ' },
    schema,
    map: autoMap(schema),
    lastBase,
    today: '2026-01-01',
    cityList: cityList as unknown as CityList,
  });
}

/** The six scored fields as shown in the form. */
export function shownAnswer(v: FormValues): Answer {
  return {
    company: v.company,
    role: v.roles[0],
    city: v.cities[0],
    workType: v.workType,
    salary: parseSalary(v.salary) ?? undefined,
    base: v.base,
  };
}
