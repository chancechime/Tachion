<h1 align="center">Tachion</h1>

<p align="center">
  <img src="assets/store/marquee-1400x560.png" alt="Tachion: quick-note every job application to Notion, right from the posting. Beside it, the form filled in for an Associate Product Manager job, with a Save to Notion button.">
</p>

Open a job posting, click the Tachion icon, check the form, press **Save**. Tachion reads the company, role, city, pay and notes from the page, warns you if you've already logged that posting, and adds the row to your Notion database. It works with the tracker you already have (your column names) or creates one for you.

<!-- Main video: in GitHub's editor, drag media/tachion-main-wide-dark.mp4 onto the line below this one. -->

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/save-dark.png">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/save-light.png">
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/save-dark.gif">
    <img src="docs/media/save-light.gif" width="800" alt="A job posting with Tachion's circle in the corner. Clicking it opens the form with company, role, city, pay and notes filled in; pressing Save shows First one today, and the circle turns into a green check.">
  </picture>
</p>

- **Works on any job page**, with extra support for LinkedIn, Indeed, Handshake, Greenhouse, Lever, Ashby, Workday and about 15 other applicant systems.
- **Your tracker, your columns.** Setup matches its fields to your columns; turn off what you don't track, and move and resize the rest right on the form.
- **Find jobs too.** Type a position and a location, and Tachion opens the matching Google search over Greenhouse, Lever, Ashby, Workday and more.
- **Several trackers.** Switch between them from the form.
- **Asks after you apply.** Finish an application on Greenhouse, Lever or Ashby, and a small card offers to save it.
- **Nothing saves without you.** Every value is editable, and Notion only changes when you press Save, unless you turn on _Save without asking_ for a site.
- **Claude (optional, experimental).** Add an Anthropic API key and Claude suggests what the page doesn't say clearly, for well under a cent a posting.
- **Private.** Your tokens stay in your browser. Tachion talks only to Notion and, if you add a key, Anthropic. No analytics.

**How it was planned and built:** [project overview](docs/overview.md) · [board](https://github.com/users/chancechime/projects/2/views/2) · [build plan and progress](PLAN.md) · [how each field works](docs/how-it-works.md)

## Get started

You need a **Notion** account and **Chrome, Edge, Firefox (140 or newer)** or another Chromium-based browser such as Brave, Opera or Dia. Tachion isn't in any browser's store; you install it from this repository. Firefox support is new and hasn't been tried by hand yet.

### 1. Install

#### Install from release (recommended)

Download the ZIP for your browser from the [latest release](https://github.com/chancechime/Tachion/releases/latest) and unzip it into a folder you'll keep: the browser loads Tachion from there every time. If there's no release yet, install from source below.

**Chrome, Chromium, Brave, Opera, Dia** (`tachion-chromium-vX.Y.Z.zip`)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the unzipped folder (the one with `manifest.json` in it).
3. Pin Tachion from the puzzle-piece menu so its icon stays in the toolbar.

**Microsoft Edge** (`tachion-edge-vX.Y.Z.zip`)

1. Open `edge://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the unzipped folder, then pin Tachion.

**Firefox** (`tachion-firefox-vX.Y.Z.zip`)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and choose `manifest.json` in the unzipped folder.

Firefox removes a temporary add-on when it restarts, so you'd load it again each time. If the release also has a `.xpi` file, that one is signed and stays: open it with Firefox instead.

#### Install from source

You need [Node.js](https://nodejs.org) 22 or newer, because the extension has to be built first.

```sh
git clone https://github.com/chancechime/Tachion.git tachion
cd tachion
npm install
npm run build        # Edge: npm run build:edge, Firefox: npm run build:firefox
```

Then load it as above, choosing `.output/chrome-mv3` (Edge: `.output/edge-mv3`, Firefox: `.output/firefox-mv3/manifest.json`).

#### Updating

1. Download the new ZIP and replace the contents of your Tachion folder with it. (From source: `git pull`, `npm install`, and build again.)
2. On the extensions page, click the **reload** arrow on Tachion's card. In Firefox, load the temporary add-on again, or open the new `.xpi`.

Your settings are kept in Chromium browsers and Edge, even if the folder moves, because Tachion has a fixed extension ID. **Coming from a copy built before the first release?** Its ID was different, so it shows up as a second Tachion with empty settings: go through setup again, then remove the old one.

The browser asks for access to the job sites Tachion shows its circle on; everywhere else it only reads a page when you click the icon.

### 2. Follow the setup tab

Setup opens by itself. It takes about two minutes:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/setup-dark.png">
    <img src="docs/images/setup-light.png" width="600" alt="Setup step 2, Choose a tracker: use a database, create a tracker, or paste a link.">
  </picture>
</p>

1. **Connect Notion.** At [notion.so/developers/tokens](https://www.notion.so/developers/tokens), click **New token**, name it Tachion, turn on **Notion API**, and set it to expire in 1 year. Copy it into setup and press **Check token**. This token can reach everything you can in Notion; to limit Tachion to pages you pick, see [below](#limit-what-tachion-can-see).
2. **Choose a tracker.** Pick your job tracker from the list. No tracker yet? Choose **Create a tracker** and the page to put it in.
3. **Match fields.** Tachion guesses which column each field goes to. Fix any match, untick fields you don't want in the form, and drag the ⠿ handles to change the order.
4. **Defaults.** Pick the starting stage and tier, the follow-up delay, how the form opens (popup or beside the posting), and whether Tachion asks to save after you apply.
5. **Places.** Optional. Check the states, Canadian provinces or other countries you're looking in, so their cities are suggested first, and add places to your tracker if you like.
6. **Done.** Optionally create a contacts database (or press **I already have one**, handy when you've used Tachion before), and paste an Anthropic API key (see [Claude](#claude-optional-experimental)).

#### Limit what Tachion can see

Use an internal connection instead of a personal token. It only sees what you share with it, and its token doesn't expire, but you need to own the workspace.

1. At [notion.so/profile/integrations](https://www.notion.so/profile/integrations), create a connection for your workspace, keep the type **Internal**, and save. Copy its token into setup.
2. In Notion, open your tracker (or a page to create one in), click **•••** → **Connections**, and add your connection. Setup's list refreshes when you come back.

You can run setup again any time from the options page.

### 3. Log your first application

Open a job posting and click the Tachion icon, or the blue circle in the corner of job sites. Check the form, then press **Save** (or ⌘↵ / Ctrl+Enter). **Open in Notion** takes you to the new row.

## Using Tachion

- **Find jobs.** Click the Tachion icon on Google or a new tab, or press **Find jobs** in the form's header. Enter positions and locations (separate several with commas), pick the job sites and how recent, and press **Search Google**. Open a result and log it as usual.
- **Popup or split.** In options, choose whether the form opens as a popup or beside the posting. Split uses Chrome's built-in Split View when your browser has it, and otherwise moves the window to the left and opens the form on the right.
- **Start over.** Options → **Reset Tachion** erases your settings in this browser, after asking twice, and takes you back to setup. Nothing in Notion changes, and your application count is kept.
- **Keyboard shortcut.** **Alt+J** (Mac: **⌃⇧J**) opens the form, the same as clicking the icon. Options → **Display** shows the current shortcut; change it at `chrome://extensions/shortcuts` (Firefox: the button there opens the right page).
- **Duplicates.** If the posting is already in your tracker, the form says so and links to the row. Saving anyway takes a second click.
- **Update stage.** On a posting you've already logged, the same banner shows its current stage. Pick a new one and press **Update stage**; only that column changes in Notion.
- **After you apply.** On Greenhouse, Lever and Ashby, an "Applied?" card appears when your application goes through, if you had that posting open in the same tab. **Save** adds the row; **Edit first** opens the form. In options, under **Job sites**, you can turn the card off, or turn on **Save without asking** for Greenhouse and Lever (off by default), which adds the row at once and shows **Undo**. This is new and hasn't been confirmed on real applications yet, so check that the row is there.
- **Notes suggestions.** As you type in Notes, Tachion offers to finish the line from the posting. Press **Tab** or click to add it, or keep typing.
- **New options.** Type a role or city that isn't in your list and it becomes a new option when you save. Dropdowns like Source end in **Add new…**.
- **Edit layout.** Press **Edit layout** under the last field to arrange the form. Drag a tile to move it or pull its corner to resize it, or pick **Half**, **Full row** or **Tall** from the previews below; bigger sizes show more, like the pay range beside Salary. You can also change the Notion column a field writes to, or hide it and add it back. With the keyboard, arrows move the focused tile, 1–3 resize it and Esc finishes. Changes are kept as you make them, per tracker; **Reset layout** goes back to the default, and **Undo** (or ⌘Z) takes back a reset or a hidden field.

  <p align="center">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/layout-dark.png">
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/layout-light.png">
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/layout-dark.gif">
      <img src="docs/media/layout-light.gif" width="720" alt="Edit layout: the Salary tile is dragged to the top of the form, then its corner is pulled wider, and it shows the posting's pay range.">
    </picture>
  </p>

- **Unsaved edits.** Closing the popup keeps what you typed for that posting until you save or cancel.
- **Places.** Typing in **City** suggests US cities and states even before they're in your tracker; one is added to Notion when you save a job with it. In options, under **Places**, check the US states, Canadian provinces or other countries you're looking in (or **Select all**; each section has an **Uncheck all** too) to see theirs first and have "Remote, Texas" read as Texas. You can also check cities there, one by one or all at once, and press **Add to Notion**. Unchecking a place never removes anything from Notion.

  <p align="center">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/places-dark.png">
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/places-light.png">
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/places-dark.gif">
      <img src="docs/media/places-light.gif" width="720" alt="Typing spok in City suggests Spokane. In options, two Washington cities are checked and added to Notion.">
    </picture>
  </p>

- **Contacts.** Optional. In options, under **Outreach**, choose a Notion database for people, or press **Create a contacts database** to get one that's ready to use and linked to your tracker. After saving a job (or on one you've already logged), press **Add a contact** to save a name, job title, LinkedIn, email, type and message status, linked to that job. It starts from what you typed in the form's **Contact** field: "Ana Ruiz, recruiter, ana@wingtip.com" fills in the name, type and email. For LinkedIn, paste the link or type just its ending (`anaruiz`). Setting the status to **Sent** fills in today and a follow-up 7 days later. You type or paste the details; Tachion doesn't read LinkedIn profiles.

  <p align="center">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/media/contact-dark.png">
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/contact-light.png">
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/contact-dark.gif">
      <img src="docs/media/contact-light.gif" width="720" alt="Add Ana Ruiz to contacts opens a contact with the name and type filled in. Typing anaruiz in LinkedIn becomes the full link, and the contact is saved.">
    </picture>
  </p>

- **Your count.** The form's header shows how many applications you logged today; hover it, or look at the Saved screen, for the all-time total. It counts saves made with Tachion in this browser.
- **More trackers.** Options → Databases → **Add a database**. Each one has its own fields and defaults. With two or more, a dropdown in the form's header switches between them.

How each field is filled, and the rules behind it: [docs/how-it-works.md](docs/how-it-works.md).

## Claude (optional, experimental)

> **Experimental.** This is a work in progress and hasn't been tested on real postings yet. Check everything it fills in before you save. Tachion works fully without it.

With an Anthropic API key, Claude reads the posting when the form opens and suggests the company, role, city, work type, salary, resume version and short notes (pay, benefits, schedule, must-haves). Fields it filled carry a small sparkle until you edit them, it never overwrites what you typed, and nothing is saved until you press Save.

1. Create a key at [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys). This is the Claude Console, separate from a claude.ai subscription; add a few dollars of credit under **Billing**.
2. Paste it on setup's last step or in options, under **Claude**.

**Cost:** one request per posting. With the default model (Claude Haiku 5.5) that's about $0.001–0.002, roughly a dollar per 500–1,000 postings. Turn off _Ask Claude automatically_ to run it only when you press **Fill with Claude**.

## Privacy

- Your Notion token and Anthropic key are stored only in this browser (`chrome.storage.local`).
- Tachion sends requests only to `api.notion.com` and, with a key, `api.anthropic.com`. No analytics, no other servers.
- **Find jobs** opens an ordinary Google search in a new tab when you press the button, so Google sees that search. Tachion doesn't read the results.
- On the job sites in [`lib/sites.ts`](lib/sites.ts), a small script shows the circle. On Greenhouse, Lever and Ashby it also notices when an application goes through; to do that, Tachion remembers the postings you open there for up to 24 hours, or until the browser quits. Elsewhere Tachion reads a page only when you click its icon.

## Troubleshooting

| What you see                                     | What to do                                                                                                                                                                                                                   |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Notion rejected the token"                      | The token was copied wrong, was removed, or expired (personal tokens last a year at most). Make a new one at [notion.so/developers/tokens](https://www.notion.so/developers/tokens) and paste it in options.                 |
| Your database isn't in the list                  | The list shows the ones edited most recently: edit yours in Notion and refresh, or use **Paste a link**. With an internal connection, open the database (or the page it's in) → **•••** → **Connections** → your connection. |
| "column … is gone"                               | A matched column was renamed or deleted in Notion. Click **Fix in options** and pick the new column.                                                                                                                         |
| A dropdown has no **Add new…**                   | It's a status column. Notion doesn't let apps add status options; add it in Notion first.                                                                                                                                    |
| Split opens a separate window instead of a split | Your browser doesn't have Chrome's Split View (Dia, Edge, Firefox, older Chrome). In Dia, set **Split style** to **Window split** in options.                                                                                |
| Tachion disappeared after restarting Firefox     | Temporary add-ons last until Firefox closes. Load it again, or use the signed `.xpi` if the release has one.                                                                                                                 |
| Split does nothing in fullscreen                 | macOS fullscreen windows can't be resized. Leave fullscreen, or use popup mode.                                                                                                                                              |
| "Anthropic rejected the API key"                 | Create a new key in the Claude Console and check there's credit under Billing.                                                                                                                                               |

## Development

```sh
npm run dev          # Chrome with the extension loaded, reloads on change
npm test             # unit tests (Vitest)
npm run e2e          # end-to-end tests against a mock Notion and Anthropic (Playwright)
npm run lint         # type check + Prettier
npm run eval         # extraction accuracy on saved pages; add ANTHROPIC_API_KEY=… to score Claude too
```

<details>
<summary>All scripts</summary>

| Command                        | What it does                                                                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev` / `dev:edge`     | WXT dev mode with a fresh browser profile                                                                                                     |
| `npm run build` / `build:edge` | Production builds in `.output/`                                                                                                               |
| `npm run build:firefox`        | Firefox build in `.output/firefox-mv3`                                                                                                        |
| `npm run zip`                  | Store-ready zip                                                                                                                               |
| `npm run lint`                 | `tsc --noEmit` and the Prettier check                                                                                                         |
| `npm test`                     | Unit tests                                                                                                                                    |
| `npm run e2e`                  | Builds against a local mock (`.output/e2e`) and drives the extension in Chromium                                                              |
| `npm run eval`                 | Scores what the form would show on saved postings, for free; `EVAL_HELD=1` adds the held half; with `ANTHROPIC_API_KEY` it also scores Claude |
| `npm run eval:import`          | Adds captured postings from Downloads to the accuracy test                                                                                    |
| `npm run assets`               | Renders the icons and store images from `lib/brand.ts`                                                                                        |
| `npm run cities`               | Regenerates the bundled US city list from Census data                                                                                         |
| `npm run cities:world`         | Regenerates the bundled city list for Canada and other countries from GeoNames                                                                |

</details>

CI runs lint, unit tests, all three builds and the end-to-end tests on every push.

### Releasing (maintainers)

```sh
git tag vX.Y.Z && git push origin vX.Y.Z
```

The [release workflow](.github/workflows/release.yml) builds that commit, sets the version from the tag, and publishes a GitHub Release with the three ZIPs and generated notes. A tag with a suffix, like `v1.2.0-rc.1`, becomes a pre-release.

**Signed Firefox add-on (optional).** With two repository secrets, each release also gets a `.xpi` that Firefox keeps after a restart. Create API credentials at [addons.mozilla.org/developers/addon/api/key](https://addons.mozilla.org/developers/addon/api/key/), then add them under **Settings** → **Secrets and variables** → **Actions** as `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`. The add-on is signed as unlisted, so it doesn't appear in Mozilla's store. Pre-releases aren't signed.

**Extension ID.** The `key` in [`wxt.config.ts`](wxt.config.ts) keeps the Chromium ID the same on every computer. Don't change it: a new key means a new ID, and everyone's settings start empty.

**Built with** TypeScript, React and [WXT](https://wxt.dev), calling the Notion and Claude APIs with plain `fetch`, with no other runtime dependencies.

**City data:** US places from the [US Census Bureau](https://www.census.gov) (public domain); other countries from [GeoNames](https://www.geonames.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), filtered and shortened.

**More docs**

- [Project overview](docs/overview.md): goals, architecture, timeline, specs and decisions.
- [How it works](docs/how-it-works.md): how each field is read and filled.
- [Manual QA checklist](docs/qa-checklist.md): what to check in a real browser before a release.
- [Accuracy test](docs/accuracy-test.md): how to measure the reader on real postings.
- [PLAN.md](PLAN.md): build plan and progress.

<details>
<summary>Refreshing the eval option lists</summary>

The eval scores role and city matching against option lists: your real ones in `tests/eval/options.local.json` (git-ignored, so your Notion options aren't committed) when it exists, otherwise the sample `tests/eval/options.json`. To refresh yours, copy the Position/Role options and the city options from your Location column (work types removed) into `options.local.json` in the same shape. Option names only, no token.

</details>
