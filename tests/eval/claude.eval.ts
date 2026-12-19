/**
 * Scores Claude's extraction against hand-checked answers.
 * Run: ANTHROPIC_API_KEY=sk-ant-... npm run eval   (costs a fraction of a cent per page)
 *
 * Add a case: save a real posting (Cmd+S, "Webpage, Complete" or "HTML Only") into
 * tests/eval/pages/, then add an entry to tests/eval/cases.json with answers you checked.
 * tests/eval/options.local.json (git-ignored; else the sample options.json) holds the Position/Role and city options,
 * so role/city matching is scored against the real lists.
 */
import { describe, expect, it } from 'vitest';
import { callClaude, DEFAULT_CLAUDE_MODEL } from '@/lib/claude';
import { BASE_OPTIONS, options, pageHtml, score } from './score';

const apiKey = process.env.ANTHROPIC_API_KEY ?? '';
const model = process.env.CLAUDE_MODEL || DEFAULT_CLAUDE_MODEL;

function pageText(file: string): string {
  const doc = new DOMParser().parseFromString(pageHtml(file), 'text/html');
  doc.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
  return doc.body?.textContent ?? '';
}

describe.skipIf(!apiKey)(`Claude extraction (${model})`, () => {
  it('scores each field', async () => {
    const share = await score((c) =>
      callClaude(
        {
          url: c.url,
          pageText: pageText(c.page),
          roleOptions: options.roles ?? [],
          cityOptions: options.cities ?? [],
          baseOptions: BASE_OPTIONS,
        },
        { apiKey, model },
      ),
    );
    // Fails only on a big drop, so prompt changes that make things worse are caught.
    expect(share).toBeGreaterThanOrEqual(Number(process.env.EVAL_MIN ?? 0.8));
  }, 180_000);
});
