# Daily application counter

**Intent.** Keep momentum on long application days: after each save, Tachion says "good job" and shows how many applications you've logged today (local date).

**Goals.** Count of today's saves on the Saved screen with an encouraging line that varies by count; a small "N today" chip in the form header when N > 0; resets at local midnight.

**Non-goals.** Daily goal setting, streaks, history views, counting rows added in Notion by hand or from another browser.

**Anti-goals.** Guilt-tripping copy; any network call or telemetry for this; counting something that wasn't actually saved.

**Approaches.**

- A. Local count in `chrome.storage.local`, bumped after each successful create. Instant, offline, no extra API call; misses rows created outside this browser's Tachion. **Picked** (matches PLAN.md Phase 4 "local-only application counter").
- B. Query Notion for rows with Date Applied = today on form open. Always accurate, but one more API call per open and a delayed number.

**Decided.**

- Stored as `{ date: 'YYYY-MM-DD', count, total }` (local date via `lib/dates.ts` `today()`); a different date reads as 0 for today. `total` is the all-time count, kept for the resume line later.
- Incremented only after `create` succeeds (duplicate not saved = no count). Phase 3 silent logging will count, and its Undo will decrement.
- Saved screen headline with count-based copy; header chip shown only when today's count > 0.

**Left to the builder.** Exact copy lines, chip styling (colour tokens only in `form.css`), where the increment lives (background `create` handler, so every save path counts).
