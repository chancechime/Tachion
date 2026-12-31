# Accuracy test

Measures how well Tachion's built-in reader fills the form on 20 real job postings. It doesn't use Claude and costs nothing.

You save the postings from your own browser, check the right answers by hand, and run one command. Allow about 2 minutes per posting.

**What stays private.** Saved pages can contain your name and other details from signed-in sites, so never share them. They go in `tests/eval/real/`, and the answers in `tests/eval/cases.local.json`. Git ignores both. Only totals are ever committed.

Run everything from your main Tachion folder, not a temporary worktree: ignored files are lost when a worktree is deleted.

## 1. Pick the postings

Pick them before looking at how Tachion does on them, and don't swap one out because it scores badly.

- [ ] LinkedIn: 4
- [ ] Greenhouse: 3
- [ ] Workday: 3
- [ ] Ashby or Lever: 4
- [ ] Indeed: 2
- [ ] Company career pages: 4

Among those 20:

- [ ] At least 3 with hourly pay
- [ ] At least 3 fully remote
- [ ] At least 3 with no pay listed
- [ ] At least 2 from staffing agencies

## 2. Save each posting

1. Copy the capture code: `pbcopy < scripts/capture-page.js`
2. Open the posting in Dia or Chrome and wait until it has fully loaded. Close any open messages.
3. Right-click the page → **Inspect** → **Console**.
4. Paste and press Enter. The first time, the browser may ask you to type `allow pasting`.
5. A `tachion-capture-….json` file downloads. The Console says "Saved …" and warns if something looks off.

Faster for many pages: in DevTools, open **Sources** → **Snippets**, make a new snippet and paste the code once. On each posting, open it and press ⌘↵.

**Posting inside a company page.** Some career pages show a Greenhouse, Ashby or Lever posting in a frame. If so, the Console's message tells you. Open the menu at the top of the Console that says **top**, choose the frame with that site's address, and run the code again. Use only the second file, and delete the first.

The code only reads the page and makes a file. It sends nothing anywhere.

## 3. Add them to the test

```sh
npm run eval:import
```

This reads the captures in your Downloads folder and shows how many of each kind you still need. For files somewhere else, add their paths: `npm run eval:import -- path/to/file.json`.

To capture a posting again (say it hadn't loaded), save it again and run `npm run eval:import -- --replace path/to/new-file.json`. Its answers need checking again.

Afterwards, delete the `tachion-capture-…` files from Downloads.

## 4. Check the answers

Open `tests/eval/cases.local.json`. Each posting has draft answers from Tachion's own reader, **so they may be wrong**. Read the posting first, decide each answer yourself, then compare.

| Field      | What to write                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| `company`  | The hiring company as the posting writes it. For an agency post that names its client, the client.              |
| `role`     | The job title as written, without "(Remote)" and the like. If your tracker already has that role, use its name. |
| `city`     | City only, no state. With several, the first one listed.                                                        |
| `workType` | `"Remote"`, `"Hybrid"` or `"On-site"`, only if the page says so.                                                |
| `salary`   | Lowest yearly pay in dollars, as a plain number: `95000`. Hourly pay or another currency: `null`.               |
| `base`     | The resume version you would send. Always pick one.                                                             |

- `"?"` means Tachion found nothing. Replace every one.
- `null` (no quotes) means **the page doesn't say**. Leaving that field blank then counts as right, so be sure.
- Fix `site` and `traits` (`"hourly"`, `"remote"`, `"no pay"`, `"agency"`) if they're off. They only feed the checklist counts.
- When all six are right, change `"confirmed": false` to `true`. Unconfirmed postings are never scored.

A finished one looks like this:

```json
{
  "confirmed": true,
  "capture": "jobs.lever.co-20270104-101500.json",
  "url": "https://jobs.lever.co/example/1",
  "site": "Ashby or Lever",
  "set": "tune",
  "traits": ["remote", "no pay"],
  "expected": {
    "company": "Example Co",
    "role": "Data Analyst",
    "city": null,
    "workType": "Remote",
    "salary": null,
    "base": "DATA"
  },
  "causes": {}
}
```

## 5. Score

```sh
npm run eval
```

Each field is counted as one of:

- **right**: the correct value, or blank when the page doesn't say
- **blank**: on the page, but Tachion left it empty
- **wrong**: Tachion filled in something incorrect

Wrong is worse than blank: you notice an empty field, but a wrong one can slip into Notion.

**Two halves.** The import marks 10 postings `tune` and 10 `held`. The normal command scores only the tune half and says how many held ones it skipped. Fix the reader using the tune half. Then run the held half to see whether the fixes work on postings nobody tuned for:

```sh
EVAL_HELD=1 npm run eval
```

Run it as rarely as you can. Once you fix something because of a held posting, that posting no longer gives a fair score.

**Misses.** Every miss is listed with what was expected and what Tachion gave. When you know why, write it in that posting's `causes` and it appears in the next report: `"causes": { "salary": "range has no per-year wording" }`.

## How the score works

- It runs the extension's own reader and form code, with your Notion option lists from `tests/eval/options.local.json` if you have that file, else the sample `options.json`.
- **Resume version.** When no job-title rule matches, the form uses the last version you saved. A saved page can't tell what that was, so `GENERAL` stands in. That guess counts in the main table because the form would show a value there. The report then says how many times it was used, how many of those happened to be right, and the score without it. Record both.
- **City.** Your option "Redmond WA" counts as right for "Redmond", because the form reuses it.
- **Company and role** must match apart from capitals, spaces and hyphens. "Acme" for "Acme Inc." is wrong.
- **Frames.** For a posting inside a company page, only the frame is scored. The extension also reads the page around it to fill gaps, so it can do slightly better.
- **Time** covers reading the page and filling the form, measured on your computer outside the browser. It leaves out loading the page.
- With `ANTHROPIC_API_KEY` set, the same command also sends each scored posting's text to Anthropic and scores Claude.

## Results

Fill in after a real run. Totals only: no company names, links or misses.

Date: \_\_\_\_ · Commit: \_\_\_\_ · Postings: \_\_\_\_ tune, \_\_\_\_ held

| Field          | Tune: right / blank / wrong | Held: right / blank / wrong |
| -------------- | --------------------------- | --------------------------- |
| Company        |                             |                             |
| Role           |                             |                             |
| City           |                             |                             |
| Work type      |                             |                             |
| Salary         |                             |                             |
| Resume version |                             |                             |
| **Overall**    |                             |                             |

|                              | Tune | Held |
| ---------------------------- | ---- | ---- |
| Right because rightly empty  |      |      |
| Overall without the fallback |      |      |

Time (both halves): median \_\_\_\_ ms, slowest \_\_\_\_ ms

**How far to trust it.** 20 postings × 6 fields is 120 checks, too few to claim a precise rate. Even if every check were independent, 90% right would fit a true rate anywhere from about 83% to 94%, and fields on one page tend to fail together, so the real range is wider. One field has only 20 checks: 18 right fits anything from about 70% to 97%. Say "108 of 120 checks on 20 postings", not "90% accurate".
