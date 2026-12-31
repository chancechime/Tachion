/** Right, blank or wrong per field, and the printed report. No file access (see load.ts). */
import { matchCityOption } from '@/lib/places';
import { optionKey } from '@/lib/schema';
import { FIELDS, type Case, type Field, type Selection } from './cases';

export type Answer = Partial<Record<Field, string | number | undefined>>;
export type Verdict = 'right' | 'blank' | 'wrong';

const isBlank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';

/**
 * right: the expected value, or blank when it isn't on the page (null).
 * blank: on the page, but left empty. wrong: anything else, including a value for null.
 */
export function judge(field: Field, given: unknown, want: string | number | null): Verdict {
  if (want === null) return isBlank(given) ? 'right' : 'wrong';
  if (isBlank(given)) return 'blank';
  if (field === 'salary') return Math.abs(Number(given) - Number(want)) < 1 ? 'right' : 'wrong';
  const [a, b] = [String(given), String(want)];
  // The form reuses your option for the same city ("Redmond WA" for "Redmond").
  if (field === 'city' && matchCityOption([a], b)) return 'right';
  return optionKey(a) === optionKey(b) ? 'right' : 'wrong';
}

export interface Result {
  case: Case;
  answer: Answer;
  ms: number;
}

export type Tally = Record<Verdict, number> & {
  total: number;
  /** Part of `right`: nothing on the page and nothing filled in. */
  rightlyEmpty: number;
};
export interface Miss {
  page: string;
  /** The right company, to tell five LinkedIn files apart. */
  company: string;
  field: Field;
  verdict: Verdict;
  expected: string | number | null;
  given: string | number | undefined;
  cause: string;
}
export interface Summary {
  fields: Record<Field, Tally>;
  overall: Tally;
  misses: Miss[];
}

const empty = (): Tally => ({ right: 0, blank: 0, wrong: 0, total: 0, rightlyEmpty: 0 });

export function summarize(results: Pick<Result, 'case' | 'answer'>[]): Summary {
  const fields = Object.fromEntries(FIELDS.map((f) => [f, empty()])) as Record<Field, Tally>;
  const overall = empty();
  const misses: Miss[] = [];
  for (const { case: c, answer } of results) {
    for (const f of FIELDS) {
      const want = c.expected[f];
      if (want === undefined) continue;
      const verdict = judge(f, answer[f], want);
      for (const t of [fields[f], overall]) {
        t.total++;
        t[verdict]++;
        if (want === null && verdict === 'right') t.rightlyEmpty++;
      }
      if (verdict !== 'right')
        misses.push({
          page: c.page,
          company: String(c.expected.company ?? ''),
          field: f,
          verdict,
          expected: want,
          given: answer[f],
          cause: c.causes?.[f]?.trim() ?? '',
        });
    }
  }
  return { fields, overall, misses };
}

/** Runs one reader over the cases, timing each. */
export async function run(
  cases: Case[],
  answer: (c: Case) => Promise<{ answer: Answer; ms: number }> | { answer: Answer; ms: number },
): Promise<Result[]> {
  const out: Result[] = [];
  for (const c of cases) out.push({ case: c, ...(await answer(c)) });
  return out;
}

const pct = (n: number, total: number) => (total ? `${Math.round((100 * n) / total)}%` : '-');
export const tallyText = (t: Tally) =>
  `${t.right} right (${pct(t.right, t.total)}), ${t.blank} blank, ${t.wrong} wrong of ${t.total}`;

function table(s: Summary): string {
  const row = (cells: (string | number)[]) =>
    '  ' + cells.map((c, i) => (i ? String(c).padStart(8) : String(c).padEnd(9))).join('');
  const line = (name: string, t: Tally) =>
    row([name, t.right, t.blank, t.wrong, t.total, pct(t.right, t.total)]);
  return [
    row(['field', 'right', 'blank', 'wrong', 'checks', 'right %']),
    ...FIELDS.map((f) => line(f, s.fields[f])),
    line('overall', s.overall),
  ].join('\n');
}

const show = (v: unknown) => (isBlank(v) ? '(blank)' : JSON.stringify(v));

/** "Median 3 ms, slowest 9 ms (page)". */
export function timing(results: Result[]): string {
  if (!results.length) return '';
  const sorted = [...results].sort((a, b) => a.ms - b.ms);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid]!.ms : (sorted[mid - 1]!.ms + sorted[mid]!.ms) / 2;
  const slowest = sorted.at(-1)!;
  return `median ${median.toFixed(1)} ms, slowest ${slowest.ms.toFixed(1)} ms (${slowest.case.page})`;
}

/** Which cases a run left out. Printed on every run so a partial score can't pass for a full one. */
export function selectionText(s: Selection): string {
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const lines = [
    s.synthetic
      ? `${count(s.cases.length, 'synthetic page')} (no real postings yet). The reader was tuned on these, so this is not an accuracy figure.`
      : `${count(s.cases.length, 'real posting')} scored.`,
    `Skipped: ${count(s.heldSkipped, 'held case')}${s.heldSkipped ? ' (EVAL_HELD=1 scores them)' : ''}, ${count(s.unconfirmed, 'unconfirmed case')}.`,
  ];
  return lines.join('\n');
}

/** The report for one group of cases. */
export function report(title: string, results: Result[]): string {
  const s = summarize(results);
  return [
    `${title}: ${results.length} page${results.length === 1 ? '' : 's'}`,
    table(s),
    `  ${s.overall.rightlyEmpty} of the ${s.overall.right} right are fields left empty because the page doesn’t say.`,
    s.misses.length ? 'Misses:' : 'No misses.',
    ...s.misses.map(
      (m) =>
        `  ${m.page}${m.company ? ` (${m.company})` : ''} | ${m.field} | ${m.verdict} | expected ${show(m.expected)} | given ${show(m.given)} | likely cause: ${m.cause || '________'}`,
    ),
  ].join('\n');
}

/** Tune and held apart, then together, so tuning on one half shows up as a gap. */
export function reportAll(results: Result[], synthetic = false): string {
  if (synthetic) return report('Synthetic pages', results);
  const of = (set: string) => results.filter((r) => r.case.set === set);
  const parts = (['tune', 'held'] as const)
    .filter((set) => of(set).length)
    .map((set) => report(set === 'tune' ? 'Tune half' : 'Held half', of(set)));
  if (parts.length > 1) parts.push(`Both halves\n${table(summarize(results))}`);
  return parts.join('\n\n');
}
