# Tachion Build Plan

The working checklist: what's built (ticked) and what's open (unticked), phase by phase. For the goals, design and timeline, start with the [project overview](docs/overview.md). Open work is also on the [board](https://github.com/users/chancechime/projects/2/views/2).

| Phase | Done | Open |
| --- | --- | --- |
| Phase 1: Click to log (no AI) | 19 | 0 |
| Phase 1.5: Circle on job sites | 6 | 0 |
| Phase 2: Claude fills in the details (experimental) | 19 | 2 |
| Any Notion tracker (2026-12-18) | 14 | 0 |
| Look and feel (2026-12-18) | 3 | 2 |
| Outreach contacts (2026-12-23) | 5 | 0 |
| 0.2 (planned 2026-12-31) | 5 | 3 |
| 1.0.0 (2026-12-31) | 9 | 0 |
| Phase 3: Notice when you've applied | 7 | 1 |
| Find jobs (2026-12-24) | 4 | 0 |
| Phase 4: Later | 4 | 3 |
| Videos and overview (started 2026-12-31) | 3 | 1 |
| README revamp (2026-12-19) | 3 | 0 |
| **Total** | **101** | **12** |

Counted on 2026-12-31.

## Phase 1: Click to log (no AI)
- [x] Scaffold WXT + React + TypeScript project, MV3, Chrome and Edge builds
- [x] Options page: Notion token, database ID, display mode (popup / split), follow-up offset, defaults
- [x] Popup mode
- [x] Split mode: resize current window to left ~2/3, open form window on right ~1/3, restore on close
- [x] Split mode uses Chrome's built-in Split View when available (feature-detected, 50/50), window split as fallback
- [x] Fetch Notion schema, cache in `chrome.storage`, refresh in background
- [x] Form with dropdowns built from schema: Interview Stage, Base, Tier, Source, Location (work type + city)
- [x] Position/Role: type-to-filter combobox over existing options, allow new; one role per application (2026-12-18: picking another replaces it; older drafts keep the first)
- [x] Prefill from page: JSON-LD `JobPosting`, then meta tags and title
- [x] Prefill defaults: Link, Website, Source from hostname, Date Applied = today, Stage = Applied, Follow-up = today + 7
- [x] Duplicate check by `Link` before create
- [x] Create row; show success with a link to the new Notion page
- [x] Vitest: extract.ts, map.ts, Source mapping, duplicate logic
- [x] Playwright: one end-to-end form fill and save against a mocked Notion
- [x] GitHub Actions: lint, test, build on every push
- [x] README with setup steps and manual QA checklist
- [x] Popup keeps unsaved edits per posting (session storage) when it closes on blur
- [x] Works with the author's own Notion (confirmed 2026-12-31)
- [x] Finish the manual checklist against the real database (`docs/qa-checklist.md`)

## Phase 1.5: Circle on job sites
- [x] Job site list (`lib/sites.ts`): Greenhouse, Workday, Lever, Ashby, iCIMS, SuccessFactors, Taleo/Oracle, SmartRecruiters, Workable, Jobvite, BambooHR, Rippling, JazzHR, Paylocity, UKG, ADP, Breezy, Teamtailor, Dover, LinkedIn Jobs, Indeed, Handshake
- [x] Floating circle on postings (LinkedIn/Indeed job pages only; follows single-page navigation); hide per page; options toggle
- [x] Circle opens the form in an in-page panel (iframe, web-accessible only on job sites); X closes; check mark after save
- [x] Company name from ATS URLs for the new sites
- [x] Postings embedded on company sites (Ashby/Greenhouse/Lever iframes): read from the iframe, Link = posting, Website = company site, circle inside the embed placed in view
- [x] Manual QA on real postings for each site family

## Phase 2: Claude fills in the details (experimental)
Claude is optional (needs API credits). The non-AI items below cover most of it without a key.
- [x] Options page: Anthropic API key, auto-run toggle, model
- [x] `claude.ts`: one structured-output call per posting, schema-validated
- [x] Extract company, role, location, salary when the page lacks structured data
- [x] Suggest Base (which resume variant to tailor from)
- [x] Match role and location to existing Notion options to avoid near-duplicates
- [x] Fill Notes with pay range, benefits, schedule, must-have requirements
- [x] Show Claude's suggestions in the form, visibly marked, for review before Save
- [ ] Eval set: ~20 saved job pages + expected fields in `tests/eval/` (3 synthetic starter cases so far; add real pages)
- [x] `npm run eval`: per-field accuracy score; rerun after prompt changes
- [x] Eval option lists: real Position/Role and city options from Notion (now in git-ignored `tests/eval/options.local.json`)
- [x] Playwright: mocked Anthropic endpoint (`WXT_ANTHROPIC_BASE`, e2e build only); covers Claude tags, tag removal on edit, user values never overwritten, 401 key error
- [x] README: Anthropic key setup, cost note, Phase 2 manual QA; CLAUDE.md "Claude usage" matches the code
- [x] Base from the job title by rules (`lib/base.ts`); follows role edits until the user picks one
- [x] Notes from the page without Claude: pay (hourly too), benefits, schedule from JSON-LD; pay from page text
- [x] Free eval: `npm run eval` scores the built-in extractor + Base rules on the same cases (no key)
- [x] Read the page body: header line under the title (city as "City, ST", work type, full company name), "Location:" lines, agency client ("on behalf of our client, X" → company X, Source Agency)
- [x] City resolution offline (`lib/places.ts`): your options ignoring an added state, City ST, bundled US list (Census, 10k+), state/country fallback only to existing options; no map API (network rule)
- [x] Built-in baseline (3 synthetic pages, 2026-12-17): 12/18 (67%) before body reading; 18/18 after (tuned on these pages, so recheck once real pages are in)
- [x] Review of the Claude request against Anthropic's reference (2026-12-31): time limit, clearer errors, half emoji and repeated options removed, late answers ignored
- [ ] Before dropping the "experimental" label (needs API credits): run `npm run eval` with a real key, record the Claude baseline score, and try it on real postings
- [x] Manual QA pass for Phase 2 (`docs/qa-checklist.md`)

## Any Notion tracker (2026-12-18)
- [x] Field map per database (`lib/fields.ts`): Tachion fields matched to the user's columns by type and name; Company and Link required; unmatched fields hidden; values written by column type (status/select, url/text, one or two location columns)
- [x] Several databases: `databases[]` + `activeDb`; migration from one-database settings (no setup needed for an existing install); schema cache and last Base per database; real data source ID removed from code and tests
- [x] Setup tab on install (`entrypoints/setup/`): token check (`/users/me`), choose a shared database (`/search`), create a tracker (`POST /databases`, `lib/template.ts`), match fields, defaults
- [x] Options: databases list (default, fields, defaults, remove, add), "Run setup again"
- [x] Form: database switcher in the header (2+ databases); switching keeps typed values, rechecks duplicates and becomes the default
- [x] Tick fields on/off per database (kept matched, not shown or saved); a half-width field left without its buddy takes the whole row
- [x] "Add new…" in dropdowns over select columns (Source, Resume, a select Stage); status columns can't take new options through the API. Created trackers start Resume with "General"
- [x] Setup moves on by itself after the token check and after connecting a database
- [x] Setup: step-by-step sharing guide when Notion shows nothing (refreshes when you return to the tab); optional Anthropic key on the last step, checked with a free `GET /v1/models` before it's saved
- [x] Six-dot drag handles (`components/Sortable.tsx`, no library; mouse, touch and keyboard): reorder databases and form fields
- [x] Resume version (Base) for everyone: optional, any select name (Base, Resume, CV, Track…), shown under the column's name; title rules pick options named anything ("Data CV"); Claude prompt no longer assumes ADMIN/DATA/…; one-resume users leave it Not used
- [x] Eval options: real lists moved to git-ignored `tests/eval/options.local.json`; sample `options.json` committed
- [x] Tests: autoMap (author, foreign, created template), writing by type, migration, drag helpers; e2e for setup + create tracker, foreign database save + switch, reordering by keyboard and by mouse drag
- [x] Manual QA (`docs/qa-checklist.md`, "Any tracker") against a real workspace

## Look and feel (2026-12-18)
- [x] Form and in-page panel redesign: company name as a serif title under the posting link, posting fields first, details below a divider, sentence-case labels, "⌘↵ to save" in the footer
- [x] Color theme follows the device, no setting: light = white, white, orange (`#c94a0c`); dark = black, black, blue (`#5b8cff`). Shared by the form, options page and in-page panel; no web fonts (network rule); reduced motion respected
- [ ] Decide the logo color in light mode (the mark and job-site circle are still brand blue next to orange)
- [ ] Rerun `npm run assets` after updating the form mock in `scripts/build-assets.ts` (store screenshot still shows the old look and several roles); only needed before a store listing
- [x] Options page in both themes: checkboxes and radios use the accent; section headings in sentence case

## Outreach contacts (2026-12-23)
- [x] Options → Outreach: choose a contacts database; says which relation column links it to the tracker
- [x] **Add a contact** after saving a job and on the "Already logged" banner; saved with a relation to the job's row
- [x] Status Sent fills Sent on (today) and Follow up on (+7 days); unsaved contacts survive the popup closing
- [x] Tests: columns, dates, payload; e2e for options, save, already-logged job, split mode
- [x] Manual QA against the real database (`docs/qa-checklist.md`, "Outreach contacts")

## 0.2 (planned 2026-12-31)
Plans and specs: `docs/superpowers/`. New AI features are on hold (2026-12-31); Claude autofill stays as it is.
- [x] Briefcase icon and README fixes (still to check by eye in Dia's toolbar)
- [x] Tile layout: move, resize, re-map and hide fields on the form
- [x] Tile visuals and motion: pay bar, stage track, follow-up strip, Notion colors, Undo, visual layout for new databases
- [ ] Test tile visuals with five people (`specs/2026-12-31-tile-visuals-motion-design.md`)
- [x] Keyboard shortcut, all-time total, "Update stage" on jobs already logged
- [x] Accuracy test tooling (`docs/accuracy-test.md`) and release run-through (`docs/release-1.0-checks.md`)
- [ ] Accuracy test of the built-in reader on 20 real postings: right, blank and wrong per field; results published
- [ ] On hold: Ollama. Access works, but the models that fit 8 GB get too much wrong (`specs/2026-12-31-ollama-trial.md`). Revisit if real postings often leave company, role or work type blank.

## 1.0.0 (2026-12-31)
- [x] Salary: edit the posting's pay range, kept in step with Notes; suggestions while typing Notes
- [x] Create a contacts database from options or setup, linked both ways to the tracker
- [x] Contacts start from the job's Contact text; LinkedIn takes a link or just its ending
- [x] Setup covers the "Applied?" card, Edit layout, Find jobs, Notes suggestions and the shortcut
- [x] Places: US cities and states suggested in City; choose states and add places to Notion in setup and options
- [x] Places: select all for states and cities, Canadian provinces and other countries (2026-12-31)
- [x] Setup: "I already have one" finds an existing contacts database (2026-12-31)
- [x] Version 1.0.0
- [x] Run `docs/release-1.0-checks.md` in Dia and Chrome with real Notion, then tag `v1.0.0`
- Still open from 0.2: the test with five people and the 20-posting accuracy test

## Phase 3: Notice when you've applied
- [x] Signals for Greenhouse, Lever and Ashby (`docs/superpowers/specs/2026-12-31-applied-detection-design.md`)
- [x] Watch the card appear after a real application on each of the three (`docs/qa-checklist.md`)
- [ ] Signals for Workday, LinkedIn Easy Apply and Indeed
- [x] Content script detects confirmation, including pages that change without reloading
- [x] Ask-first toast in the page corner, prefilled, one-click Save
- [x] Per-site setting to switch to silent logging (Lever and Greenhouse first): off by default, saves without asking after a detected application, shows "Logged · Undo" (Undo archives the page); duplicate check still applies; never calls Claude
- [x] Guard against false positives (e.g. "My applications" list pages)
- [x] "Applied?" card and "Logged · Undo" notice use the same theme (white/orange light, black/blue dark)

## Find jobs (2026-12-24)
- [x] Find jobs view: positions, locations, remote, keywords, posted, job sites → Google search over applicant systems, opened in a new tab
- [x] Opens by itself on Google and new tabs; header button elsewhere; last search remembered; split over several searches at Google's 32-word limit
- [x] Tests: query building, search-page detection; e2e for the search and for switching without losing edits
- [x] Manual QA in a real browser (`docs/qa-checklist.md`, "Find jobs")

## Phase 4: Later
- [ ] Fit check: compare posting to chosen resume variant, list missing keywords
- [ ] Follow-up email draft when a row's Follow-up date arrives
- [x] Keyboard shortcut to open the form
- [ ] Offline queue: hold saves and retry if Notion is down
- [x] "Update stage" button on pages already logged
- [x] Daily counter: today's count (local date) in the form header and a cheer on the Saved screen; local only, keeps an all-time total
- [x] Show the all-time total somewhere (for the resume line)

## Videos and overview (started 2026-12-31)
- [x] Recorder that films the real extension on a made-up posting (`npm run video`)
- [x] Project overview with timeline, specs and decisions (`docs/overview.md`)
- [x] Main video and four clips in three shapes, light and dark; loops in the README
- [ ] Upload the main video to the README on GitHub

## README revamp (2026-12-19)
- [x] README rewritten for users: what it does, get started (build, load, setup tab, first save), using it, Claude, privacy, troubleshooting, development
- [x] Fresh light/dark screenshots in `docs/images/` (form, setup), shown by device theme
- [x] Field-by-field details and brand moved to `docs/how-it-works.md`; QA checklist moved to `docs/qa-checklist.md`
