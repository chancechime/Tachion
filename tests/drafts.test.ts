import { describe, expect, it } from 'vitest';
import {
  DRAFT_TTL_MS,
  findDraft,
  MAX_DRAFTS,
  putDraft,
  removeDraft,
  sameValues,
  type Drafts,
} from '@/lib/drafts';
import { EMPTY_FORM } from '@/lib/map';

const v = (company: string) => ({ ...EMPTY_FORM, company });

describe('drafts', () => {
  it('stores, finds and removes a draft by link', () => {
    let d: Drafts = {};
    d = putDraft(d, 'https://a/j', v('Acme'), 1000);
    expect(findDraft(d, 'https://a/j', 2000)?.values.company).toBe('Acme');
    expect(findDraft(d, 'https://b/j', 2000)).toBeUndefined();
    d = removeDraft(d, 'https://a/j');
    expect(d).toEqual({});
  });

  it('ignores expired drafts and prunes them on write', () => {
    let d = putDraft({}, 'old', v('Old'), 0);
    expect(findDraft(d, 'old', DRAFT_TTL_MS + 1)).toBeUndefined();
    d = putDraft(d, 'new', v('New'), DRAFT_TTL_MS + 1);
    expect(Object.keys(d)).toEqual(['new']);
  });

  it(`keeps only the ${MAX_DRAFTS} most recent drafts`, () => {
    let d: Drafts = {};
    for (let i = 0; i < MAX_DRAFTS + 5; i++) d = putDraft(d, `link-${i}`, v(`C${i}`), 1000 + i);
    expect(Object.keys(d)).toHaveLength(MAX_DRAFTS);
    expect(d['link-0']).toBeUndefined();
    expect(d[`link-${MAX_DRAFTS + 4}`]).toBeDefined();
  });

  it('compares form values structurally', () => {
    expect(sameValues(v('A'), v('A'))).toBe(true);
    expect(sameValues(v('A'), v('B'))).toBe(false);
    expect(sameValues(null, v('A'))).toBe(false);
  });
});
