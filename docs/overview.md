# Project overview

Tachion is a Chrome extension that logs job applications to your own Notion tracker from the posting itself. This page covers what it solves, how it's put together, and how the work was planned.

**Status (December 31, 2026):** version 1.0.0 is built, passes its automated tests and works with the author's own Notion. The full [release run-through](release-1.0-checks.md), a test with five people and an accuracy test on real postings are still to do. Claude, which is optional, hasn't been tried with a real key. Nothing has been released to a store yet.

## The problem

Keeping a job tracker means retyping the same details for every application: company, role, city, pay, link, dates. It's easy to skip, and then you lose track of where you applied and when to follow up.

| Goal                                      | How Tachion meets it                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| Log a job without retyping it             | Reads the posting and fills in the form                                        |
| Work with the tracker people already have | Matches its fields to any Notion database's columns, or creates a tracker      |
| Never write something wrong unnoticed     | Everything is shown for review; saving is a button press unless you opt out    |
| Avoid logging a job twice                 | Checks the link in Notion before saving                                        |
| Keep data private                         | No server and no analytics; it talks only to Notion and, with a key, Anthropic |

**Left out on purpose:** user accounts, a server, analytics, and saving anything Claude suggests without a review.

## How it's put together

```mermaid
flowchart LR
  posting["Job posting"] -->|"structured data and page text"| reader["Reader (content script)"]
  reader --> form["Form (React)"]
  form <-->|"messages"| worker["Background worker"]
  worker <-->|"read columns, check duplicates, save"| notion["Notion API"]
  worker <-.->|"optional: page text in, checked fields out"| claude["Claude API"]
```

- **Rules first, AI second.** The reader and the title rules need no AI. Claude is optional, its answer must fit a fixed schema, and anything that doesn't is dropped.
- **The background worker makes every Notion and Claude request**, so web pages never see a token.

More detail: [How it works](how-it-works.md).

## How the work was planned

One person, working with AI coding agents. There was no team and there were no formal sprints. Work went in small rounds:

1. **Plan.** Features are grouped into phases with checklists in [PLAN.md](../PLAN.md).
2. **Design.** Larger features get a short spec first: goals, what's left out, the options considered and the one picked.
3. **Build** in small commits, several features on their own branches.
4. **Test.** Unit and browser tests run on every push ([workflow](../.github/workflows/ci.yml)); checks that need a person are in the [QA checklist](qa-checklist.md).
5. **Use it and adjust.** What felt wrong in use became the next change.

### Timeline

| Date              | What landed                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| December 19       | First commit, 0.1.0: form, page reader, circle on job sites, any Notion tracker, setup, optional Claude                                  |
| December 22       | Daily counter: spec, plan, then code                                                                                                     |
| December 23       | Contacts linked to logged jobs                                                                                                           |
| December 24       | Find jobs                                                                                                                                |
| December 30 to 31 | Specs for the icon, tile layout, tile visuals and "Applied?" card, then the features; the trial of AI models on your own computer; 1.0.0 |

### Specs and plans

| Feature                    | Spec                                                               | Plan                                                        |
| -------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Daily counter              | [Spec](superpowers/specs/2026-12-22-daily-counter-design.md)       | [Plan](superpowers/plans/2026-12-22-daily-counter.md)       |
| Briefcase icon             | [Spec](superpowers/specs/2026-12-30-briefcase-icon-design.md)      | [Plan](superpowers/plans/2026-12-31-briefcase-icon.md)      |
| Tile layout                | [Spec](superpowers/specs/2026-12-30-tile-layout-design.md)         | [Plan](superpowers/plans/2026-12-31-tile-layout.md)         |
| Tile visuals and motion    | [Spec](superpowers/specs/2026-12-31-tile-visuals-motion-design.md) | [Plan](superpowers/plans/2026-12-31-tile-visuals-motion.md) |
| Notice when you've applied | [Spec](superpowers/specs/2026-12-31-applied-detection-design.md)   | Steps are in the spec                                       |

### Decisions that changed the plan

| What came up                                                             | What changed                                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| A trial of AI models on an 8 GB Mac: too slow, or 11 of 18 answers right | Put on hold, with the [results written down](superpowers/specs/2026-12-31-ollama-trial.md) |
| "Base" was unclear as a field name                                       | Shown as Resume                                                                            |
| The posting's pay range couldn't be edited                               | Edited right in Salary, and kept in step with Notes                                        |
| Adding a contact after a job meant starting from an empty form           | Starts from the name already typed, and LinkedIn takes just the end of the link            |
| Claude hasn't been tried on real postings                                | Marked experimental in the app and the README                                              |

## What's next

1. Finish the release run-through, then tag 1.0.0.
2. Measure the reader on 20 real postings and publish the result ([how](accuracy-test.md)).
3. Watch five people use it and write down what they get stuck on.
4. Try Claude with a real key and record its score.

Open work is on the [board](https://github.com/users/chancechime/projects/2/views/2), started on December 31, 2026. Before that, everything was tracked in [PLAN.md](../PLAN.md), which stays as the record of what was built.
