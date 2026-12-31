/** The accuracy test's cases: their shape, checks, and which ones a run scores. No file access. */
import { matchOption, WORK_TYPES } from '@/lib/schema';

export type Field = 'company' | 'role' | 'city' | 'workType' | 'salary' | 'base';
export const FIELDS: Field[] = ['company', 'role', 'city', 'workType', 'salary', 'base'];
export const BASE_OPTIONS = ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL'];

/** Draft value for something the reader didn't find; a person has to replace it. */
export const UNCHECKED = '?';

export type Expected = Partial<Record<Field, string | number | null>>;

/** A case ready to score. */
export interface Case {
  /** Page file, and the name shown in the report. */
  page: string;
  url: string;
  set: 'tune' | 'held';
  /** null = not on the page, so blank is the right answer. */
  expected: Expected;
  /** Why the reader missed a field, written in by a person after a run. */
  causes?: Partial<Record<Field, string>>;
}

/** Target mix: how many postings of each kind. */
export const SITE_TARGETS = {
  LinkedIn: 4,
  Greenhouse: 3,
  Workday: 3,
  'Ashby or Lever': 4,
  Indeed: 2,
  'Company page': 4,
} as const;
export type Site = keyof typeof SITE_TARGETS;

export const TRAIT_TARGETS = { hourly: 3, remote: 3, 'no pay': 3, agency: 2 } as const;
export type Trait = keyof typeof TRAIT_TARGETS;

/** One entry of tests/eval/cases.local.json. */
export interface LocalCase {
  /** true once a person has checked every answer against the posting. */
  confirmed: boolean;
  /** File in tests/eval/real/. */
  capture: string;
  url: string;
  site: Site;
  set: 'tune' | 'held';
  traits: Trait[];
  expected: Expected;
  causes: Partial<Record<Field, string>>;
}

/** What is wrong with an entry; empty when it can be used. Answers are checked once confirmed. */
export function caseProblems(c: LocalCase, bases: string[] = BASE_OPTIONS): string[] {
  const out: string[] = [];
  if (!c || typeof c !== 'object') return ['is not a case'];
  if (typeof c.confirmed !== 'boolean') out.push('"confirmed" must be true or false');
  if (c.set !== 'tune' && c.set !== 'held') out.push('"set" must be "tune" or "held"');
  if (typeof c.capture !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.json$/.test(c.capture))
    out.push('"capture" must be a file name in tests/eval/real/');
  if (typeof c.url !== 'string' || !URL.canParse(c.url)) out.push('"url" is not a link');
  if (c.confirmed !== true) return out;

  for (const f of FIELDS) {
    const v = c.expected?.[f];
    if (v === undefined) out.push(`${f}: missing (use null if it isn’t on the page)`);
    else if (v === UNCHECKED) out.push(`${f}: still "?" (type the answer, or null)`);
    else if (v === null) {
      if (f === 'base') out.push('base: pick the resume version you would send');
    } else if (f === 'salary') {
      if (typeof v !== 'number' || !(v > 0)) out.push('salary: use a number like 95000, or null');
    } else if (typeof v !== 'string' || !v.trim()) out.push(`${f}: use text in quotes, or null`);
    else if (f === 'workType' && !matchOption(WORK_TYPES, v))
      out.push(`workType: use ${WORK_TYPES.join(', ')} or null`);
    else if (f === 'base' && !matchOption(bases, v)) out.push(`base: use ${bases.join(', ')}`);
  }
  return out;
}

export interface Selection {
  /** Cases to score. */
  cases: Case[];
  /** True when these are the made-up starter pages, not real postings. */
  synthetic: boolean;
  /** Confirmed held cases left out because the run didn't ask for them. */
  heldSkipped: number;
  /** Entries nobody has confirmed yet; never scored. */
  unconfirmed: number;
}

/**
 * Real postings when there are any, else the synthetic pages. Unconfirmed cases never count and
 * held ones only when asked for. Real entries that can't be scored never fall back to the
 * synthetic pages, so one can't be mistaken for the other.
 */
export function selectCases(
  synthetic: Omit<Case, 'set'>[],
  local: LocalCase[],
  opts: { held: boolean; bases?: string[] },
): Selection {
  if (!local.length)
    return {
      cases: synthetic.map((c) => ({ ...c, set: 'tune' })),
      synthetic: true,
      heldSkipped: 0,
      unconfirmed: 0,
    };

  const problems = local.flatMap((c, i) =>
    caseProblems(c, opts.bases).map((p) => `${c?.capture ?? `entry ${i + 1}`}: ${p}`),
  );
  const names = local.map((c) => c?.capture);
  for (const n of new Set(names.filter((x, i) => names.indexOf(x) !== i)))
    problems.push(`${n}: listed twice`);
  if (problems.length)
    throw new Error(`Fix tests/eval/cases.local.json first:\n  ${problems.join('\n  ')}`);

  const confirmed = local.filter((c) => c.confirmed);
  const chosen = confirmed.filter((c) => opts.held || c.set === 'tune');
  return {
    cases: chosen.map((c) => ({
      page: c.capture,
      url: c.url,
      set: c.set,
      expected: c.expected,
      causes: c.causes,
    })),
    synthetic: false,
    heldSkipped: confirmed.length - chosen.length,
    unconfirmed: local.length - confirmed.length,
  };
}

/** Progress towards the target mix, one line per kind. */
export function mixReport(cases: LocalCase[]): string {
  const line = (name: string, n: number, target: number) =>
    `  ${n >= target ? 'done' : `need ${target - n}`.padEnd(4)}  ${name}: ${n}/${target}`;
  return [
    `${cases.length} of 20 postings, ${cases.filter((c) => c.confirmed).length} confirmed ` +
      `(${cases.filter((c) => c.set === 'tune').length} tune, ${cases.filter((c) => c.set === 'held').length} held)`,
    ...Object.entries(SITE_TARGETS).map(([k, t]) =>
      line(k, cases.filter((c) => c.site === k).length, t),
    ),
    ...Object.entries(TRAIT_TARGETS).map(([k, t]) =>
      line(`${k} (at least)`, cases.filter((c) => c.traits?.includes(k as Trait)).length, t),
    ),
  ].join('\n');
}
