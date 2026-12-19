/** Shared by the eval files: loads cases.json and scores answers per field. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { optionKey } from '@/lib/schema';

export type Field = 'company' | 'role' | 'city' | 'workType' | 'salary' | 'base';
export const FIELDS: Field[] = ['company', 'role', 'city', 'workType', 'salary', 'base'];
export type Answer = Partial<Record<Field, string | number | undefined>>;

export interface Case {
  page: string;
  url: string;
  /** null = the right answer is "not found". */
  expected: Partial<Record<Field, string | number | null>>;
}

const dir = __dirname;
export const cases = JSON.parse(readFileSync(join(dir, 'cases.json'), 'utf8')) as Case[];

// Your real lists (git-ignored) when present, else the committed sample.
const localOptions = join(dir, 'options.local.json');
const optionsFile = existsSync(localOptions) ? localOptions : join(dir, 'options.json');
export const options = existsSync(optionsFile)
  ? (JSON.parse(readFileSync(optionsFile, 'utf8')) as { roles?: string[]; cities?: string[] })
  : {};

export const BASE_OPTIONS = ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL'];

export function pageHtml(file: string): string {
  return readFileSync(join(dir, 'pages', file), 'utf8');
}

function same(field: Field, got: unknown, want: unknown): boolean {
  if (want === null || want === undefined) return got === undefined || got === '';
  if (got === undefined || got === '') return false;
  if (field === 'salary') return Math.abs(Number(got) - Number(want)) < 1;
  return optionKey(String(got)) === optionKey(String(want));
}

/** Prints per-field accuracy and misses; returns the overall share right. */
export async function score(answer: (c: Case) => Promise<Answer> | Answer): Promise<number> {
  const hits = Object.fromEntries(FIELDS.map((f) => [f, { right: 0, total: 0 }])) as Record<
    Field,
    { right: number; total: number }
  >;
  const misses: string[] = [];

  for (const c of cases) {
    const got = await answer(c);
    for (const f of FIELDS) {
      if (!(f in c.expected)) continue;
      hits[f].total++;
      if (same(f, got[f], c.expected[f])) hits[f].right++;
      else
        misses.push(
          `${c.page} ${f}: got ${JSON.stringify(got[f])}, want ${JSON.stringify(c.expected[f])}`,
        );
    }
  }

  console.table(
    FIELDS.map((f) => ({
      field: f,
      right: `${hits[f].right}/${hits[f].total}`,
      accuracy: hits[f].total ? `${Math.round((100 * hits[f].right) / hits[f].total)}%` : '-',
    })),
  );
  const right = FIELDS.reduce((n, f) => n + hits[f].right, 0);
  const total = FIELDS.reduce((n, f) => n + hits[f].total, 0);
  console.log(
    `Overall: ${right}/${total} (${Math.round((100 * right) / total)}%) on ${cases.length} pages`,
  );
  if (misses.length) console.log(`Misses:\n  ${misses.join('\n  ')}`);
  return total ? right / total : 1;
}
