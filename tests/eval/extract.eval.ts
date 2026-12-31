/**
 * Scores what the form would show from the built-in reader alone (no Claude): lib/extract.ts,
 * then the real prefill (lib/prefill.ts) against your option lists. Free and offline.
 * Run: npm run eval   (EVAL_HELD=1 adds the held half; EXTRACT_MIN sets a floor, default 0)
 * Steps: docs/accuracy-test.md
 */
import { describe, expect, it } from 'vitest';
import { extractFromDocument } from '@/lib/extract';
import { loadPage, options, selection } from './load';
import { formValues, LAST_BASE, shownAnswer } from './reader';
import { reportAll, run, selectionText, summarize, tallyText, timing } from './score';

describe('Built-in reader (no Claude)', () => {
  it('scores each field', async (ctx) => {
    console.log(`Built-in reader\n${selectionText(selection)}`);
    if (!selection.cases.length) return ctx.skip('nothing to score');

    const results = await run(selection.cases, (c) => {
      const { doc } = loadPage(c);
      const start = performance.now();
      const v = formValues(extractFromDocument(doc, c.url), c.url, options, LAST_BASE);
      return { answer: shownAnswer(v), ms: performance.now() - start };
    });

    // Base again without the "last used" fallback: only what the job title rules decided.
    const rulesOnly = results.map((r) => {
      const job = extractFromDocument(loadPage(r.case).doc, r.case.url);
      return { case: r.case, answer: shownAnswer(formValues(job, r.case.url, options)) };
    });
    const [shown, rules] = [summarize(results), summarize(rulesOnly)];
    const filled = rulesOnly.filter((r) => !r.answer.base).length;

    console.log(
      [
        reportAll(results, selection.synthetic),
        '',
        `Resume version (base): the form falls back to the last one you saved when no title rule matches.`,
        `Here ${LAST_BASE} stands in for it. It filled ${filled} of ${results.length}, and ${shown.fields.base.right - rules.fields.base.right} of those happened to be right.`,
        `Without the fallback: base ${tallyText(rules.fields.base)}; overall ${tallyText(rules.overall)}.`,
        '',
        `Time to read a page and fill the form: ${timing(results)}. Measured here, not in a browser; loading the page isn’t included.`,
      ].join('\n'),
    );
    expect(shown.overall.right / shown.overall.total).toBeGreaterThanOrEqual(
      Number(process.env.EXTRACT_MIN ?? 0),
    );
  }, 60_000);
});
