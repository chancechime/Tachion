# Briefcase Icon and README Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the T-in-a-circle mark with the briefcase everywhere, and fix the two broken spots in the README.

**Architecture:** All artwork stays in `lib/brand.ts` behind its four existing exports, so the headers and options page pick it up without edits. The PNGs are rendered from it by `npm run assets`.

**Tech Stack:** TypeScript, WXT, Vitest, Playwright (asset rendering).

**Spec:** `docs/superpowers/specs/2026-12-30-briefcase-icon-design.md`

## Global Constraints

- Artwork is copied from the spec exactly: main mark, small mark, on-blue mark.
- Brand colors don't change: blue `#2f5bd3`, yellow `#ffcf4a`. The on-blue side is `#b9cbf8`.
- No new dependencies.
- The saved state still turns the job page circle into a green check.

## Review Focus

- The 18px form header uses the small mark; the 24-grid one is mush at that size (Task 1 test).
- The circle's glyph is on-blue art, not blue on blue (Task 1 test).
- The store images keep no round shadow behind a mark that isn't round (Task 2, by eye).
- The toolbar icon on a dark toolbar: the white face must stay visible (Task 2, by eye).
- `git clone` with the README's command works for someone who isn't the owner (Task 3).

---

### Task 1: Artwork in brand.ts

**Files:**

- Modify: `lib/brand.ts`, `docs/how-it-works.md` (Brand section)
- Test: `tests/brand.test.ts` (new)

**Interfaces:**

- Produces, names unchanged: `GLYPH_SVG: string` (on-blue mark, 28px), `markSvg(size: number): string`, `MARK_16_SVG: string` (small mark, 16px), `markOnBlueSvg(size: number): string`
- Produces, new: `BRAND.onBlueSide = '#b9cbf8'`

- [ ] **Step 1: Write the failing tests**

```ts
it('uses the small mark below 24px', () => {
  expect(markSvg(18)).toContain('viewBox="0 0 16 16"');
  expect(markSvg(18)).toContain('width="18"');
  expect(markSvg(24)).toContain('viewBox="0 0 24 24"');
});
it('draws no circle background', () => {
  for (const svg of [markSvg(40), MARK_16_SVG, GLYPH_SVG, markOnBlueSvg(96)])
    expect(svg).not.toMatch(/r="(8|12)"/);
});
it('puts pale-on-blue art in the job page circle', () => {
  expect(GLYPH_SVG).toContain('width="28"');
  expect(GLYPH_SVG).toContain(BRAND.onBlueSide);
  expect(markOnBlueSvg(96)).toContain(BRAND.onBlueSide);
});
```

- [ ] **Step 2:** `npx vitest run tests/brand.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Rewrite the four exports with the spec's three drawings, one constant per drawing. Update the file's top comment to describe the briefcase.
- [ ] **Step 4:** `npx vitest run tests/brand.test.ts`. Expected: PASS.
- [ ] **Step 5:** In `docs/how-it-works.md`, rewrite the Mark line (a briefcase with a T and a yellow dot) and the on-blue sentence (white front, pale blue side).
- [ ] **Step 6:** `npm run lint && npm test && npm run build`. Expected: all pass.
- [ ] **Step 7:** Commit: `Briefcase mark`

### Task 2: Icons and store images

**Files:**

- Modify: `scripts/build-assets.ts`
- Regenerate: `public/icon/*.png`, `assets/store/*.png`

**Interfaces:**

- Consumes: `markSvg`, `MARK_16_SVG`, `markOnBlueSvg`, `GLYPH_SVG`, `BRAND`

- [ ] **Step 1:** `onBlue(size)` returns the on-blue mark with no radius or shadow.
- [ ] **Step 2:** In the marquee, replace `markSvg(64)` with a 64px circle, background `BRAND.blue`, holding `GLYPH_SVG`; its round shadow stays.
- [ ] **Step 3:** `npm run assets`. Expected: 7 "wrote" lines.
- [ ] **Step 4:** Open all seven images. Check the 16px icon on `#eeeeee` and `#2b2b2b`.
- [ ] **Step 5:** Commit: `Regenerate icons and store images`

### Task 3: README fixes

**Files:**

- Modify: `README.md`

- [ ] **Step 1:** Clone command becomes `git clone https://github.com/chancechime/Tachion.git tachion`.
- [ ] **Step 2:** Remove the `CLAUDE.md` line under More docs. The file is git-ignored on purpose, so the link can't work on GitHub.
- [ ] **Step 3:** Check every relative link in the README points at a tracked file (`git ls-files`). Expected: none missing.
- [ ] **Step 4:** Run the clone command signed out. If GitHub asks for a login, the repo is private: tell Chance, don't change its visibility.
- [ ] **Step 5:** `npm run lint`, then commit: `README: real clone URL, drop dead link`
