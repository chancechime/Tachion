/** Reads the cases, options and pages from disk for the eval files. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCapture, parsePage } from './capture';
import { selectCases, type Case, type LocalCase } from './cases';
import type { EvalOptions } from './reader';

const dir = __dirname;
const json = <T>(file: string): T => JSON.parse(readFileSync(join(dir, file), 'utf8')) as T;
const has = (file: string) => existsSync(join(dir, file));

// Your real lists (git-ignored) when present, else the committed sample.
export const options = json<EvalOptions>(
  has('options.local.json') ? 'options.local.json' : 'options.json',
);

export const selection = selectCases(
  json<Omit<Case, 'set'>[]>('cases.json'),
  has('cases.local.json') ? json<LocalCase[]>('cases.local.json') : [],
  { held: process.env.EVAL_HELD === '1', bases: options.bases },
);

/** A case's page, and its text as the extension would read it. */
export function loadPage(c: Case): { doc: Document; text: string } {
  if (!selection.synthetic) {
    const capture = parseCapture(readFileSync(join(dir, 'real', c.page), 'utf8'));
    return { doc: parsePage(capture.html), text: capture.text };
  }
  const doc = parsePage(readFileSync(join(dir, 'pages', c.page), 'utf8'));
  // Hand-written pages have no rendered text, so fall back to the text in the HTML.
  const copy = doc.cloneNode(true) as Document;
  copy.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
  return { doc, text: copy.body?.textContent ?? '' };
}
