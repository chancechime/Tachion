# Daily Application Counter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show "good job" + today's application count on the Saved screen, and an "N today" chip in the form header.

**Architecture:** Pure tally logic in `lib/counter.ts` (tested). Storage wrappers in `lib/storage.ts` under key `tally`. The background `create` handler bumps the tally after a successful Notion create, so every save path counts. The form reads the tally on open and after save.

**Tech Stack:** TypeScript, React, WXT, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-daily-counter-design.md`

## Global Constraints

- Local only: `chrome.storage.local`, no network, no telemetry.
- "Today" = `today()` from `lib/dates.ts` (local calendar date).
- Count only after `notion.createPage` resolves.
- Colour tokens only in `entrypoints/form/form.css`; no new dependencies.
- Copy is encouraging, never guilt-tripping.

## Review Focus

- Stored tally from yesterday → today reads 0, next bump starts at 1 (total keeps growing).
- Missing or malformed stored value (`undefined`, `{}`, string) → treated as `{date:'', count:0, total:0}`, no crash.
- Duplicate shown but not confirmed → no `create`, no bump (covered by bump living in `create` only).
- Counter storage failure must not turn a successful save into an error (wrap bump in try/catch in background).
- Form opened before midnight, saved after → Saved screen shows the post-midnight count (read tally after save, not from state).

---

### Task 1: Tally logic and storage

**Files:**

- Create: `lib/counter.ts`
- Modify: `lib/storage.ts`
- Test: `tests/counter.test.ts`

**Interfaces:**

- Produces:
  - `interface Tally { date: string; count: number; total: number }`
  - `normalizeTally(v: unknown): Tally`
  - `bumpTally(t: Tally, day: string): Tally`
  - `countToday(t: Tally, day: string): number`
  - `cheer(n: number): string`
  - storage: `getTally(): Promise<Tally>`, `recordApplication(): Promise<Tally>` (key `'tally'`)

- [ ] **Step 1: Write failing tests** in `tests/counter.test.ts`:
  - `normalizeTally(undefined)`, `normalizeTally('x')`, `normalizeTally({})` → `{ date: '', count: 0, total: 0 }`
  - `bumpTally({date:'2026-12-21',count:5,total:9}, '2026-12-22')` → `{date:'2026-12-22',count:1,total:10}`
  - `bumpTally({date:'2026-12-22',count:2,total:9}, '2026-12-22')` → `{date:'2026-12-22',count:3,total:10}`
  - `countToday({date:'2026-12-21',count:5,total:9}, '2026-12-22')` → `0`; same date → `5`
  - `cheer(1)` contains `"First one today"`; `cheer(3)` contains `"3"`; `cheer(5)`, `cheer(10)`, `cheer(25)` each non-empty and contain the number; `cheer(0)` === `''`
- [ ] **Step 2:** `npx vitest run tests/counter.test.ts` → FAIL (module not found)
- [ ] **Step 3: Implement `lib/counter.ts`.** Copy for `cheer(n)`:
  - 0 → `''`
  - 1 → `First one today. Nice start!`
  - 2–4 → `Good job! ${n} today.`
  - 5–9 → `${n} today. You're on a roll!`
  - 10+ → `${n} today. On fire!`
- [ ] **Step 4:** Add `getTally` / `recordApplication` to `lib/storage.ts` (`TALLY_KEY = 'tally'`). `recordApplication` reads, `normalizeTally`, `bumpTally(t, today())`, writes, returns.
- [ ] **Step 5:** `npx vitest run tests/counter.test.ts` → PASS; `npm run typecheck` → clean
- [ ] **Step 6: Commit** `lib/counter.ts lib/storage.ts tests/counter.test.ts`, with the message "Daily tally logic and storage"

### Task 2: Count saves and show them in the form

**Files:**

- Modify: `entrypoints/background.ts` (`case 'create'`), `entrypoints/form/App.tsx`, `entrypoints/form/form.css`
- Modify docs: `docs/how-it-works.md`, `docs/qa-checklist.md`, `PLAN.md` (Phase 4 line), `CLAUDE.md` layout (`lib/counter.ts`)

**Interfaces:**

- Consumes: `getTally`, `recordApplication`, `countToday`, `cheer`, `today()`

- [ ] **Step 1:** In background `create`, after `createPage` resolves: `await recordApplication().catch(() => {})`. Return value unchanged.
- [ ] **Step 2:** In `App.tsx`, keep `todayCount` state. Load it on mount via `countToday(await getTally(), today())`. After a successful `send({type:'create'})`, re-read it before `setPhase('saved')`.
- [ ] **Step 3:** Saved panel: `<h2>` becomes `cheer(todayCount) || 'Saved'`. Add a small muted `Saved to Notion` line above the company/role line.
- [ ] **Step 4:** `Shell` takes an optional `todayCount` prop. When it is > 0, render `<span className="today-chip" title="Applications logged today">{n} today</span>` inside `.brand`, after the wordmark or switcher. Style `.today-chip` in `form.css`: small pill using the existing accent/muted tokens, 11px.
- [ ] **Step 5:** `npm run lint && npm test && npm run build` → all pass.
- [ ] **Step 6:** Docs. Add a "Daily counter" section to how-it-works. Add QA items to the checklist (count goes up after save; unconfirmed duplicate doesn't count; resets the next day; chip hidden at 0). Add a PLAN.md line "Daily counter + cheer on Saved screen" marked [x] under Phase 4. Add `lib/counter.ts` to the CLAUDE.md layout.
- [ ] **Step 7: Commit** with the message "Daily application counter in form header and Saved screen"
