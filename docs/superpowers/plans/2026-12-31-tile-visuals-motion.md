# Tile Visuals and Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give each tile a visual that answers its question at a glance, and animate every layout change.

**Architecture:** Pure functions in `lib/visuals.ts` turn form values into drawing data (bar positions, track steps, strip days). One read-only component per visual draws that data, used by the live form, the edit-mode tiles and the size previews. Motion is CSS transitions on shared tokens; the existing reorder script in `useTileDrag.ts` is extended for size changes.

**Tech Stack:** TypeScript, React, WXT, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-31-tile-visuals-motion-design.md`. Working reference for look and timing: https://claude.ai/artifact/KDUAe2v4PV8SEmYr5D4xC1 (private to Chance).

## Global Constraints

- No new dependencies and no requests to new hosts.
- Color tokens and motion tokens live only in `entrypoints/form/form.css`.
- Order and sizes of existing layouts don't change after the update.
- Animate only `transform` and `opacity`. No loops. Nothing animates on opening the form.
- Reduced motion: no sliding, growing or drawing; fades of 120 ms or less stay.
- Text is at least 11px. Values are 16px semibold; 26px only at Tall for Salary and Follow-up.
- Only a stage named "Rejected" (compared with `optionKey`) ends an application.
- Typed values are never lost or changed by a visual. Every value stays editable at every size.
- Work on a branch `tile-visuals` from `master`. Don't push.

## Choices the spec leaves open

- **Salary stays an input.** Full row: amount input on the left, range text and bar on the right. Tall: 26px range text, bar, chips, then a "Saved amount" input.
- **Follow-up and Date applied keep the date input at every size.** The relative time ("In 7 days") sits at the right end of the label line at Half and Full row, and is the 26px value at Tall.
- **A track with more than 5 stages** can't be pressed. It shows Notion's status groups with a dropdown under it.
- **A select Stage column has no groups.** With more than 5 options it stays a dropdown with a dot.
- **Reset goes to the new visual starting layout**, for existing trackers too. Undo brings the old one back.
- **Reset and Hide share one Undo.** A newer change of either kind replaces it.

## Review Focus

- Pay text people type or Claude writes: `$95k-$120k`, `$95,000–$120,000/year`, `$24–$28/hour`, `€60,000`, `$120,000 to $95,000` (Task 1).
- The current stage is empty, new, or Rejected (Tasks 1 and 3).
- A follow-up in the past, today, or 40 days out (Task 1).
- A schema cached before this update has no colors or groups: dots and groups are left out until the refresh, with no crash (Task 1).
- Pressing a tile or dragging again while an animation is running (Task 5).

---

### Task 1: Drawing data and Notion colors

**Files:**

- Create: `lib/visuals.ts`
- Modify: `lib/schema.ts`, `lib/notion.ts` (`normalizeSchema`), `tests/e2e/mock-notion.ts` (ids, colors and groups on Stage; colors on Source, Base, Tier; add a `Rejected ` stage)
- Test: `tests/visuals.test.ts` (new), `tests/fields.test.ts` or wherever `normalizeSchema` is covered

**Interfaces:**

- Produces:
  - `NormalizedProperty` gains `colors?: Record<string, string>` (option name to Notion color name) and `groups?: { name: string; options: string[] }[]` (status only, from `status.groups[].option_ids`)
  - `payRange(text: string): { min: number; max: number } | null`
  - `payBar(range): { left: number; width: number; end: number }` in percent and dollars; `width` is 0 for one amount
  - `shortMoney(n: number): string`, `rangeText(range): string`
  - `daysFrom(iso: string, today: string): number | null`
  - `relativeDay(days: number): string`
  - `stageTrack(stage: string, options: string[], groups?): StageTrack`, where `StageTrack = { kind: 'steps' | 'groups' | 'none'; steps: { label: string; value?: string }[]; at: number; ended: boolean }`
  - `tierBars(index: number, count: number): number`

- [ ] **Step 1: Write the failing tests:**
  - `payRange`: `$95k-$120k` and `$95,000–$120,000/year` give 95000 and 120000; `$120,000 to $95,000` gives the same as in order; `$95,000` gives min and max 95000; `$24–$28/hour`, `$4,000/month`, `€60,000`, `CAD 80,000`, `competitive` and empty text give null
  - `payBar({min: 95000, max: 120000})`: `end` 150000, `left` 63.3, `width` 16.7 (one decimal). A max of 160000 gives `end` 200000; exactly 200000 gives `end` 250000
  - `rangeText`: `$95k to $120k`; one amount gives `$95k`; `$72,500` stays `$72.5k`
  - `relativeDay`: 0 `Today`, 1 `Tomorrow`, 7 `In 7 days`, -1 `Yesterday`, -3 `3 days ago`
  - `daysFrom('2027-01-07', '2026-12-31')` is 7; across the March clock change it stays exact; a half-typed date is null
  - `stageTrack('Applied ', ['Not Applied ', 'Applied ', 'Offer ', 'Rejected '])`: 3 steps without Rejected, `at` 1, `ended` false
  - `stageTrack('Rejected ', …)`: same steps, `at` -1, `ended` true
  - 8 options with groups: kind `groups`, one step per group, `at` is the group holding the stage; 8 options without groups: kind `none`
  - Empty stage: `at` -1, `ended` false
  - `tierBars(0, 3)` is 3, `tierBars(2, 3)` is 1, `tierBars(4, 5)` is 1
  - `normalizeSchema` keeps colors and groups, and leaves both out when Notion sends none
- [ ] **Step 2:** `npx vitest run tests/visuals.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `payRange` returns null when the text names an hour, day, week or month, a currency other than USD, or amounts under 1,000 after expanding `k`. `payBar.end` is the next multiple of 50,000 strictly above the max, at least 150,000.
- [ ] **Step 4:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `Drawing data for tiles, and Notion option colors`

### Task 2: Look

**Files:**

- Create: `entrypoints/form/FieldIcon.tsx`
- Modify: `entrypoints/form/controls.tsx` (`Field`, `Select`, `Segmented`), `entrypoints/form/App.tsx` (`fieldFor`), `entrypoints/form/TilePreview.tsx`, `entrypoints/form/form.css`, `lib/map.ts` (`formatSalary`)
- Test: `tests/map.test.ts`, `tests/e2e/layout.spec.ts`

**Interfaces:**

- Consumes: `NormalizedProperty.colors`
- Produces: `FieldIcon({ fieldKey })`; `OptionDot({ color?: string })`, nothing drawn without a color; `Field` gains `icon?: ReactNode` and `note?: string` (right end of the label line); `Select` and `Segmented` gain `colors?: Record<string, string>`

- [ ] **Step 1: Write the failing tests:** `formatSalary('95000')` is `$95,000` and `formatSalary('95000.5')` is `$95,000.50`; end to end, the Stage tile shows a dot with the mock's color, each tile has one icon, and an empty City tile shows `Add city`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** 14px line icons, `aria-hidden`, one per field in `FieldIcon`. Dots are 9px, colored by nine `--notion-*` tokens with light and dark values, always beside the option's name. Placeholders become `Add salary`, `Add city` and so on.
- [ ] **Step 4: States.** Hover darkens the tile by one step inside `@media (hover: hover)`. A field whose column is gone shows a warning icon, `Column is gone` and **Fix in options**, in place of its control.
- [ ] **Step 5:** `npm run lint && npm test && npm run e2e`. Check popup, split and panel in both themes. Expected: PASS.
- [ ] **Step 6:** Commit: `Tile icons, value sizes, Notion colors and states`

### Task 3: Salary, Stage and dates

**Files:**

- Create: `entrypoints/form/visuals/PayBar.tsx`, `StageTrackView.tsx`, `DayStrip.tsx`
- Modify: `entrypoints/form/App.tsx`, `entrypoints/form/TileExtras.tsx`, `lib/tiles.ts` (`tileExtras`, `choiceStyle`), `entrypoints/form/form.css`
- Test: `tests/tiles.test.ts`, `tests/e2e/layout.spec.ts`

**Interfaces:**

- Consumes: Task 1
- Produces: `PayBar({ range })`, `StageTrackView({ track, colors, onPick? })`, `DayStrip({ days })`. Without `onPick` the track is plain text and shapes, so it can sit inside a button.

- [ ] **Step 1: Write the failing end-to-end tests:**
  - Notes with `Pay: $95k–$120k`, Salary at Full row: the bar is there with the name `$95,000 to $120,000 a year`; changing Notes to an hourly rate removes the bar and keeps the text
  - Salary at Tall still saves the typed amount to Notion
  - Stage at Full row: pressing Offer sets it, and the save writes `Offer `
  - Stage set to Rejected: the track has class `ended` and shows `Rejected`; no step is marked current
  - Follow-up at Tall: the strip shows with the date 7 days out; at 40 days out there's no strip and the text reads `In 40 days`
  - Follow-up at Half: the label line reads `In 7 days`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the spec's table for Salary, Stage, Follow-up and Date applied. The track is a radiogroup with arrow keys. The bar is `role="img"`. Strip days are 0 to 14; other dates show text only.
- [ ] **Step 4:** Tall Stage shows the track and every option as a button, Rejected included.
- [ ] **Step 5:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 6:** Commit: `Pay bar, stage track and follow-up strip`

### Task 4: Other visuals and size previews

**Files:**

- Create: `entrypoints/form/visuals/TierBars.tsx`
- Modify: `entrypoints/form/App.tsx`, `entrypoints/form/TilePreview.tsx`, `entrypoints/form/TileExtras.tsx`, `lib/tiles.ts`, `entrypoints/form/form.css`
- Test: `tests/tiles.test.ts`, `tests/e2e/layout.spec.ts`

**Interfaces:**

- Produces: `TierBars({ filled, count })`; `noteChips(notes: string): { chips: string[]; rest: string }` in `lib/tiles.ts`

- [ ] **Step 1: Write the failing tests:**
  - `noteChips('Pay: $95k\nBenefits: medical, 401(k)\nGood team')` gives chips `$95k` and `medical, 401(k)`, rest `Good team`
  - End to end: no `.preview-value` in the size picker has `scrollWidth` over `clientWidth`, for every field and allowed size
  - Editing Notes at Tall keeps the Pay, Benefits and Schedule lines
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** the rest of the spec's table. Tall Notes shows the chips above the full, unchanged text box. Role and City mark a new value with `new` at Full row and up. Work type gets three icon buttons.
- [ ] **Step 4:** `TilePreview` draws with the same visual components. Picker previews use `shortMoney`, 11px labels and 12px values, and leave out quick picks.
- [ ] **Step 5:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 6:** Commit: `Remaining tile visuals and truer size previews`

### Task 5: Layout motion

**Files:**

- Modify: `entrypoints/form/form.css`, `entrypoints/form/useTileDrag.ts`, `entrypoints/form/LayoutEditor.tsx`, `entrypoints/form/App.tsx`
- Test: `tests/e2e/layout.spec.ts`

**Interfaces:**

- Produces: tokens `--motion-press: 100ms`, `--motion-fast: 120ms`, `--motion-base: 220ms`, `--motion-panel-in: 240ms`, `--motion-panel-out: 190ms`, `--motion-draw: 300ms`, `--ease-out`, `--ease-move`, `--ease-settle` with the spec's exact curves; each `.tile` gains `.tile-bg`, `.tile-shadow` and `.tile-ring` layers

- [ ] **Step 1: Write the failing end-to-end tests** using `element.getAnimations({ subtree: true })`:
  - Resizing Salary from Half to Tall animates `.tile-bg` for 220ms, and no animation touches a property other than `transform` or `opacity`
  - With `reducedMotion: 'reduce'`, resizing and moving start no `transform` animation
  - Pressing another size mid-animation ends at the second size
  - Leaving edit mode: typing in the form works right away, before the panel has finished leaving
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement the spec's Edit mode, Moving and Sizing tables.** Read durations and curves from the tokens once per drag. On a size change, scale `.tile-bg` and `.tile-ring` from the old box to the new one and cross-fade the contents. Replace the animated `box-shadow` with the `.tile-shadow` layer's opacity. A new change starts from where the tile is drawn now.
- [ ] **Step 4:** Leaving: the form is live at once and the panel leaves as an overlay with `pointer-events: none`.
- [ ] **Step 5:** Record a drag and a resize in DevTools with 4x CPU slowdown. Expected: no layout work after the first frame of each change. Note the result in the commit.
- [ ] **Step 6:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 7:** Commit: `Motion for moving, sizing and edit mode`

### Task 6: Value motion and Saved

**Files:**

- Create: `entrypoints/form/SavedMark.tsx`
- Modify: `entrypoints/form/visuals/*.tsx`, `entrypoints/form/App.tsx`, `lib/counter.ts`, `entrypoints/form/form.css`
- Test: `tests/counter.test.ts`, `tests/e2e/form.spec.ts`

**Interfaces:**

- Produces: `celebrates(n: number): boolean` in `lib/counter.ts`, true for 1, 5 and 10; `SavedMark({ full }: { full: boolean })`

- [ ] **Step 1: Write the failing tests:** `celebrates` for 0, 1, 2, 5, 9, 10 and 11; end to end, the first save shows the drawn check and the second shows it already finished; `Open in Notion` can be pressed right away in both.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement the spec's Values table.** The pay bar draws only when its range goes from none to some, not on a restored draft. Track, strip and tier bars use CSS transitions on values that change, never on first render. Values the AI filled fade in 30ms apart, in form order.
- [ ] **Step 4:** `npm run lint && npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5:** Commit: `Motion for values and saving`

### Task 7: Undo, starting layout and docs

**Files:**

- Create: `components/UndoToast.tsx`
- Modify: `entrypoints/form/LayoutEditor.tsx`, `entrypoints/form/App.tsx`, `lib/tiles.ts`, `lib/storage.ts`, `docs/how-it-works.md`, `docs/qa-checklist.md`, `README.md`, `PLAN.md`, `scripts/build-assets.ts`
- Test: `tests/tiles.test.ts`, `tests/fields.test.ts`, `tests/e2e/layout.spec.ts`

**Interfaces:**

- Produces: `VISUAL_SIZES: TileSizes = { salary: 'full', stage: 'full', followUp: 'tall' }`; `Settings.layoutOffer: 'pending' | 'done'`; `UndoToast({ text, onUndo, onClose })`, open for 5 seconds and held while hovered or focused

- [ ] **Step 1: Write the failing tests:**
  - A database added after the update starts with `VISUAL_SIZES`; a stored one keeps `sizes` exactly as it was
  - Reset, then Undo within 5 seconds, restores order, sizes and hidden fields; same for Hide
  - An existing install sees `Try the visual layout` once; accepting changes sizes only, and Undo puts them back; either answer means it never returns
  - A new install never sees the offer
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** Reset goes to `VISUAL_SIZES` for every database. The offer is a quiet note above Edit layout, shown only when no size was ever changed.
- [ ] **Step 4:** Steps, chips and corners measure at least 24px, and 44px under `@media (pointer: coarse)`.
- [ ] **Step 5: Docs.** Size table and pay bar rules in how-it-works; motion, reduced motion and keyboard checks in the QA checklist; new README screenshots and store form card.
- [ ] **Step 6:** `npm run lint && npm test && npm run build && npm run e2e`. Expected: PASS.
- [ ] **Step 7:** Commit: `Undo, visual starting layout and docs`

## After the build

Run the spec's test with five people. Fix what fails before merging to `master`.
