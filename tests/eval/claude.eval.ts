/**
 * Scores Claude's extraction on the same cases. Needs a key and costs a fraction of a cent a page:
 * ANTHROPIC_API_KEY=sk-ant-... npm run eval   (EVAL_HELD=1 adds the held half)
 * Sends each page's text to Anthropic: the text the browser showed for captured postings, like
 * the extension does.
 */
import { describe, expect, it } from 'vitest';
import { callClaude, DEFAULT_CLAUDE_MODEL } from '@/lib/claude';
import { BASE_OPTIONS } from './cases';
import { loadPage, options, selection } from './load';
import { reportAll, run, selectionText, summarize, timing } from './score';

const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
const model = process.env.CLAUDE_MODEL || DEFAULT_CLAUDE_MODEL;

describe.skipIf(!apiKey)(`Claude extraction (${model})`, () => {
  it('scores each field', async (ctx) => {
    console.log(`Claude (${model})\n${selectionText(selection)}`);
    if (!selection.cases.length) return ctx.skip('nothing to score');

    const results = await run(selection.cases, async (c) => {
      const pageText = loadPage(c).text;
      const start = performance.now();
      const answer = await callClaude(
        {
          url: c.url,
          pageText,
          roleOptions: options.roles ?? [],
          cityOptions: options.cities ?? [],
          baseOptions: options.bases ?? BASE_OPTIONS,
        },
        { apiKey, model },
      );
      return { answer, ms: performance.now() - start };
    });
    console.log(
      `${reportAll(results, selection.synthetic)}\n\nTime per request: ${timing(results)}.`,
    );
    const { overall } = summarize(results);
    // Fails only on a big drop, so prompt changes that make things worse are caught.
    expect(overall.right / overall.total).toBeGreaterThanOrEqual(
      Number(process.env.EVAL_MIN ?? 0.8),
    );
  }, 180_000);
});
