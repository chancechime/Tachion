# Tile Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let people move, resize, re-map, hide and add form fields as tiles, on the form itself.

**Architecture:** Pure layout logic lives in `lib/tiles.ts`. The form draws each field at its stored size. Edit mode swaps the live fields for `LayoutEditor`, which draws read-only tile previews, so no input can be changed or lose its value while arranging. Every change is written straight to the database's settings.

**Tech Stack:** TypeScript, React, WXT, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-tile-layout-design.md`

## Global Constraints

- Size names shown to people: Half, Full row, Tall. Never S, M, L.
- Existing users see the same field order and widths until they change something.
- No new dependencies. Color tokens only in `entrypoints/form/form.css`.
- Layout edits never write to Notion.
- Typed values survive entering and leaving edit mode.
- Tiles have a minimum height and never clip their dropdowns.
- `.fields > .field` and the `wide` class stay: existing end-to-end tests rely on them.

## Review Focus

- Moving a tile when hidden fields sit between visible ones: it lands where it was dropped, hidden fields keep their place (Task 1).
- Stored sizes that are unknown or not allowed for a field fall back to the default (Task 1).
- Esc in edit mode leaves edit mode; it must not close the form and discard the draft (Task 3).
- Popup closed mid-edit: the layout change is already saved, and so is the draft (Task 3).
- Switching to a column whose options lack the current value: the value is matched to the new column the same way switching databases does it (Task 3).

---

### Task 1: Layout logic and storage

**Files:**

- Create: `lib/tiles.ts`
- Modify: `lib/fields.ts` (move `fullRowFields` out), `lib/storage.ts`, `entrypoints/form/App.tsx` (import only)
- Test: `tests/tiles.test.ts` (new), `tests/fields.test.ts` (move the `fullRowFields` tests; the migration test's expected database gains `sizes: {}`)

**Interfaces:**

- Consumes: `FIELD_BY_KEY`, `DEFAULT_ORDER`, `FieldKey`, `FieldMap`, `columnsFor` from `lib/fields.ts`; `move` from `lib/sortable.ts`
- Produces:
  - `type TileSize = 'half' | 'full' | 'tall'`; `type TileSizes = Partial<Record<FieldKey, TileSize>>`
  - `sizesFor(key: FieldKey): TileSize[]`
  - `sizeOf(key: FieldKey, sizes?: TileSizes): TileSize`
  - `fullRowFields(order: FieldKey[], sizes?: TileSizes): Set<FieldKey>`
  - `loneHalves(order: FieldKey[], sizes?: TileSizes): Set<FieldKey>`
  - `moveShown(order: FieldKey[], shown: FieldKey[], key: FieldKey, to: number): FieldKey[]`
  - `freeColumns(key: FieldKey, map: FieldMap, schema: NormalizedSchema | null): string[]`
  - `notesLines(notes: string): { pay?: string; benefits?: string; schedule?: string }`
  - `closestOptions(options: string[], current: string, n?: number): string[]`
  - `TrackerDb.sizes: TileSizes`, `{}` in `newTrackerDb`

- [ ] **Step 1: Write the failing tests** with these assertions:
  - `sizeOf`: `role`, `workType`, `city`, `tier` are `full`; `notes` is `tall`; `salary` is `half`; `sizeOf('salary', { salary: 'huge' as never })` is `half`; `sizeOf('website', { website: 'tall' })` is `half`
  - `sizesFor('website')` and `sizesFor('contact')` equal `['half', 'full']`; `sizesFor('salary')` equals all three
  - The three existing `fullRowFields` cases pass unchanged with no sizes
  - `fullRowFields(['salary', 'stage'], { salary: 'full' })` contains both; `loneHalves` of the same contains only `stage`
  - `moveShown(['role', 'base', 'salary', 'tier'], ['role', 'salary', 'tier'], 'tier', 0)` equals `['tier', 'role', 'base', 'salary']`
  - `moveShown(['role', 'base', 'salary', 'tier'], ['role', 'salary', 'tier'], 'role', 1)` equals `['base', 'salary', 'role', 'tier']`
  - `freeColumns('source', …)` with Source, Base and Tier columns all matched returns only `Source`; `workType` and `city` may both be offered `Location `
  - `notesLines('Pay: $95k–$120k\nSchedule: Full-time')` equals `{ pay: '$95k–$120k', schedule: 'Full-time' }`; `notesLines('')` equals `{}`
  - `closestOptions(['Product Manager', 'Data Analyst', 'Associate Product Manager'], 'Associate Product Manager')` equals `['Product Manager']`
- [ ] **Step 2:** `npx vitest run tests/tiles.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `moveShown`: take the key out of `order`, then insert it directly before the shown field now at that position, or directly after the last shown field when moving to the end. When moving down, insert directly after the shown field it passes.
  - `closestOptions`: rank by number of shared words (`optionKey`, split on spaces), ties keep list order, zero shared words and the current value are left out, `n` defaults to 3.
- [ ] **Step 4:** `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit: `Tile layout logic and storage`

### Task 2: Fields drawn as tiles

**Files:**

- Create: `entrypoints/form/TileExtras.tsx`
- Modify: `entrypoints/form/App.tsx` (`fieldFor`), `entrypoints/form/controls.tsx` (`Field`), `entrypoints/form/form.css`
- Test: `tests/e2e/layout.spec.ts` (new; setup copied from `trackers.spec.ts`)

**Interfaces:**

- Consumes: `sizeOf`, `fullRowFields`, `notesLines`, `closestOptions`
- Produces: `Field` gains `size?: TileSize`, adding class `half`, `full` or `tall`; `TileExtras({ fieldKey, size, values, options, onPick })` renders what the spec's table adds beyond the control

- [ ] **Step 1: Write the failing end-to-end tests:**
  - `sizes from settings shape the form`: with `sizes: { salary: 'tall', stage: 'tall' }`, the Salary field has classes `wide` and `tall`, and Stage shows a radiogroup instead of a dropdown
  - `an old install looks the same`: a stored database without `sizes` gives the same `wide` fields as before
  - `the role list isn't cut off`: open the Role list; its last visible row is clickable
- [ ] **Step 2:** `npm run build` with the e2e env as `global-setup.ts` does, then `npx playwright test layout`. Expected: FAIL.
- [ ] **Step 3: Implement the spec's size table.** Work type, Tier and Stage at Full row use `Segmented` up to 4 options, else `Select`. All five choice fields at Tall use wrapped buttons. Date quick picks: Date applied offers Today and Yesterday; Follow-up offers 3, 7 and 14 days from today. Notes at Half or Full row is a one-line input that keeps the other lines when edited.
- [ ] **Step 4: Style.** Add `--tile` (`#f3f3f3` light, `#1c1c1c` dark). A tile is a `--tile` box, 14px radius, 60px minimum height, label inside, control without its own border, `overflow: visible`. Focus outline goes on the tile.
- [ ] **Step 5:** Replace the AI border and "Claude" pill with a sparkle after the label, `aria-label="Filled by Claude"`. Update the `form.spec.ts` checks that look for the pill to look for that label.
- [ ] **Step 6:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 7:** Commit: `Fields as tiles in three sizes`

### Task 3: Edit mode

**Files:**

- Create: `entrypoints/form/LayoutEditor.tsx`, `entrypoints/form/TilePreview.tsx`
- Modify: `entrypoints/form/App.tsx`, `entrypoints/form/form.css`
- Test: `tests/e2e/layout.spec.ts`

**Interfaces:**

- Consumes: everything from Task 1; `updateTracker`, `reconcile`
- Produces:
  - `TilePreview({ fieldKey, size, values, label })`: read-only text for a field at a size, used for tiles and for the three picker previews
  - `LayoutEditor({ db, map, schema, values, onChange, onDone })`, where `onChange(patch: Pick<Partial<TrackerDb>, 'map' | 'fieldOrder' | 'hidden' | 'sizes'>): void`

- [ ] **Step 1: Write the failing end-to-end tests:**
  - `resize, hide and re-map are kept`: Edit layout, select Salary, choose Tall, hide Tier, Done; reopen the form; Salary is Tall and Tier is gone
  - `re-mapping changes where the value saves`: free the Base column in settings first, set Source to write to Base, save, and check `mock.created`
  - `typed values survive`: type a contact, enter and leave edit mode, the contact is still there
  - `Esc leaves edit mode only`: the form is still open and Edit layout is visible
  - `keyboard`: focus a tile, press 3, then ArrowDown; size and order are stored
  - `Reset`: order, sizes and hidden fields return to default; column matches stay
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: App wiring.** `editing` state; **Edit layout** button after `.fields`; header shows **Done** in place of its actions; footer Cancel and Save hidden while editing. ⌘↵ does nothing while editing. `onChange` updates `db` and `dbRef`, calls `updateTracker`, and runs `reconcile` on the values when `map` changed.
- [ ] **Step 4: Editor.** Tiles are focusable buttons labelled `Salary, Half`. Lone Half tiles are followed by a dashed "Room for a small tile" space. The panel has "How should Salary look?", a button per allowed size holding a `TilePreview` with its name below (`aria-pressed`), a "Writes to Notion column" select from `freeColumns`, Hide, add-back buttons, and Reset. The panel sticks to the bottom of the popup. Announce size and position changes in an `aria-live="polite"` element.
- [ ] **Step 5:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 6:** Commit: `Edit the layout on the form`

### Task 4: Drag to move and resize

**Files:**

- Modify: `lib/tiles.ts`, `entrypoints/form/LayoutEditor.tsx`, `entrypoints/form/form.css`
- Test: `tests/tiles.test.ts`, `tests/e2e/layout.spec.ts`

**Interfaces:**

- Produces: `sizeFromDrag(width: number, height: number, grid: { width: number; row: number; gap: number }, allowed: TileSize[]): TileSize`

- [ ] **Step 1: Write the failing unit test** for `grid = { width: 372, row: 60, gap: 8 }`: 180x60 is `half`; 300x60 is `full`; 180x110 is `tall`; 180x110 with `['half', 'full']` is `half`. Thresholds: Tall when height passes `row * 1.5 + gap`, else Full row when width passes 75% of the grid.
- [ ] **Step 2: Write the failing end-to-end tests:** dragging a tile onto another stores the new order; dragging Salary's corner down stores `tall`.
- [ ] **Step 3: Implement** with pointer events on the window. Dragging a tile reorders live; dragging the corner resizes live. Store once, on release. Moves animate over 180ms, not at all under `prefers-reduced-motion`.
- [ ] **Step 4:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `Drag tiles to move and resize`

### Task 5: Docs and pictures

**Files:**

- Modify: `README.md`, `docs/how-it-works.md`, `docs/qa-checklist.md`, `PLAN.md`, `scripts/build-assets.ts` (form card)
- Regenerate: `docs/images/*.png`, `assets/store/*.png`

- [ ] **Step 1:** README "Using Tachion" gains an **Edit layout** entry. how-it-works gets the size table. The options page help text mentions editing on the form.
- [ ] **Step 2:** QA checklist: popup, split and in-page panel; light and dark; keyboard only; an existing install looks unchanged.
- [ ] **Step 3:** Redraw the store form card with tiles, `npm run assets`, retake the four README screenshots.
- [ ] **Step 4:** `npm run lint`, then commit: `Docs and screenshots for tile layout`
