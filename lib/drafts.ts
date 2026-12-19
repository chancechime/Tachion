import type { FormValues } from './map';

/**
 * Unsaved form edits, keyed by the posting's normalized link. The toolbar popup
 * closes whenever focus leaves it, so edits are kept here and restored on reopen.
 */
export interface Draft {
  values: FormValues;
  savedAt: number;
}

export type Drafts = Record<string, Draft>;

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_DRAFTS = 20;

/** Drops expired drafts and keeps only the most recent MAX_DRAFTS. */
export function pruneDrafts(drafts: Drafts, now: number): Drafts {
  const fresh = Object.entries(drafts)
    .filter(([, d]) => now - d.savedAt < DRAFT_TTL_MS)
    .sort(([, a], [, b]) => b.savedAt - a.savedAt)
    .slice(0, MAX_DRAFTS);
  return Object.fromEntries(fresh);
}

export function putDraft(drafts: Drafts, link: string, values: FormValues, now: number): Drafts {
  return pruneDrafts({ ...drafts, [link]: { values, savedAt: now } }, now);
}

export function removeDraft(drafts: Drafts, link: string): Drafts {
  const { [link]: _removed, ...rest } = drafts;
  return rest;
}

/** The unexpired draft for this link, if any. */
export function findDraft(drafts: Drafts, link: string, now: number): Draft | undefined {
  const d = drafts[link];
  return d && now - d.savedAt < DRAFT_TTL_MS ? d : undefined;
}

export function sameValues(a: FormValues | null, b: FormValues | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
