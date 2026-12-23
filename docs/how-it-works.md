# How Tachion works

The details behind each part of the form. For setup, see the [README](../README.md).

- **Your tracker, your columns:** each Tachion field (Company, Position, Link, Stage…) is matched to one of your columns by name and type when a database is added, and you can change the match in options. Values are written in whatever shape the column needs: status or select, URL or text, one Location column or separate work type and city columns. Company (the title column) and Link are required; fields you don't match or tick off are hidden and never saved. Each database keeps its own matches, field order and defaults.
- **Several databases:** with two or more, a dropdown in the form's header switches between them. What you've typed stays, the duplicate check reruns in the new database, and your choice stays the default.
- **Contacts (outreach):** one contacts database can be chosen in options. Its columns are found by name and type (Name, Job title, Company, LinkedIn, Email, Type, Status, Sent on, Follow up on), and only the ones it has are shown and saved. The contact is linked to the job through the relation column that points at the tracker; without one, options and the form warn that it won't be linked. The database must be shared with the integration too. Unsaved contacts are kept per job until saved, **Back**, or the browser quits. In split mode the form stays open after Save when contacts are on.
- **Creating a tracker:** setup can create a database inside a page you've shared with the integration, with the columns Company, Position, Link, Website, Date applied, Stage, Source, Location, Salary, Tier, Follow-up, Contact, Notes and Resume. Stage is a select, because Notion's API can only create status columns with Notion's default options.
- **Circle on job sites:** on a job posting (on LinkedIn and Indeed only on job pages, not the feed or search pages), a blue circle appears in the bottom-right corner. Click it to open the form in a panel inside the page; it stays open while you click around the posting, and the X closes it. After saving, the circle turns into a green check for that posting. Hover the circle and press × to hide it on that page, or turn it off on the options page.

- **Embedded postings:** many company career pages show an Ashby, Greenhouse or Lever posting inside an iframe (e.g. `finvari.com/careers?ashby_jid=…`). Tachion reads the posting from that iframe. **Link** is the clean posting URL (e.g. `https://jobs.ashbyhq.com/finvari/<id>`, without `embed=js` or `utm_*`; Greenhouse embeds become `job-boards.greenhouse.io/<company>/jobs/<id>`), **Website** is the company site you're on, and the duplicate check matches either URL. The circle also shows inside the embed, but only for a single posting, not the job list, and stays in the visible part of the embed as you scroll. Opening the form from the toolbar icon on such a page also reads the company page itself to fill any gaps.
- **Prefill order:** JSON-LD `JobPosting` → a few LinkedIn/Indeed selectors → `og:` meta tags → the page `<title>`. Earlier sources win per field. A work type in the title ("Data Analyst (Remote)") moves to the work type, and "Careers" is dropped from a company name.
- **Page body (no structured data):** the line under the job title ("Northwind Labs · El Segundo, CA (Hybrid)") gives the city (US "City, ST" or "City, State" only), the work type, and the full company name when it starts with the one from the title ("Fabrikam" → "Fabrikam Inc."). "Location: …" lines count too. Sentences are skipped, so "this role is remote-friendly" in the description doesn't set the work type.
- **City (offline, nothing leaves the browser):** the form resolves the location text found on the page, in this order:
  1. one of your Location options for the same city, ignoring an added state ("Redmond, WA" picks your "Redmond WA" or "Redmond");
  2. the city the extractor found;
  3. "City, ST" / "City, State", or a Canadian "City, Province";
  4. a bare US city name from the bundled list (`lib/data/us-cities.json`: about 3,500 US places with 10,000+ people, from Census population estimates, public domain);
  5. a state or country, only when it's already one of your options ("Remote – Texas" → Texas).

  New options are always just the city name. "United States", "Anywhere" and "Remote" are never picked, and "Washington, DC" means DC.

- **Agency posts:** "on behalf of our client, Contoso Health" makes the client the company. On the agency's own site, Source becomes Agency; on LinkedIn or Indeed it stays the board.
- **Notes without Claude:** pay (hourly and monthly too, e.g. `Pay: $24–$28/hour`), benefits and schedule (full-time, hours) come from the page's JSON-LD. Without structured pay, the first "$X–$Y per hour/year" in the page text is used; a yearly figure also fills Salary, hourly pay only goes into Notes. Amounts with no unit ("$40 million raised") are ignored.
- **Defaults:**
  - Link is the tab URL with tracking params removed (LinkedIn and Indeed links are canonicalized).
  - Source comes from the hostname.
  - Date Applied is today, and Follow-up is today plus the offset.
  - Stage is `Applied ` and Tier comes from options.
  - Base comes from the job title by simple rules (`lib/base.ts`: support/help desk → SUPPORT, product/program/project manager → PRODUCT, analyst/data/BI → DATA, admin/coordinator/assistant → ADMIN), else the last one you used. Adding or changing a role moves Base along until you pick a Base yourself.
- **Claude (optional):** reads the posting's text and suggests company, role, city, work type, yearly salary, Base and a Notes summary (pay, benefits, schedule, must-haves). It reuses your existing Role and City options when one fits. Suggestions only fill empty fields (role and city also upgrade a new, unmatched value to an existing option, Base replaces the prefilled default if you haven't changed it, and Notes replaces the pay line read from the page if you haven't edited it). Every field Claude filled gets a **Claude** tag until you edit it. Nothing is saved until you press Save.
- **Dropdowns** all come from the live Notion schema, cached in `chrome.storage` and refreshed every time the form opens. Extracted roles and cities snap to existing options, ignoring case and spacing. A value with no match appears as a dashed chip and becomes a new option when you save.
- **Drafts:** the toolbar popup closes whenever you click away from it, so edits are saved as you type, per posting, and restored when you reopen the form on the same posting (with a _Start over_ link). Drafts live in session storage: they are cleared after Save, when you close the form on purpose (X, Cancel, Esc), after 24 hours, or when the browser quits.
- **Duplicates:** the data source is queried by `Link` when the form opens and again on Save. If a row exists, a banner links to it and saving needs two clicks.
- **Split mode:**
  - When the browser has Chrome's Split View API (announced for Chrome 155; detected at runtime, not by version), the form opens as a tab in the built-in **Split View**, to the right of the posting. The split always starts at 50/50 (extensions can't set the ratio); drag the divider to resize. Saving or Cancel closes the form tab and ends the split.
  - Elsewhere (Dia, Edge, older Chrome), or if the posting tab is already in a split, it falls back to a window split: the window moves to the left two thirds of its display, the form opens in its own window on the right third, and the window is restored when you save or close the form. In macOS fullscreen the window is left alone and the form shows a note.

## Brand

- **Mark:** a blue circle with a white **T** and a yellow dot, a note just jotted down. The same mark is the toolbar icon, the circle on job pages, and the form and options headers.
- **Colors:** blue `#2f5bd3` (deep `#1f3f9e`, soft `#e8eefc`), jot yellow `#ffcf4a`. On blue backgrounds the mark flips to a white circle with a blue T.
- **Theme:** follows the device's light or dark mode; there is no setting. Light is white with orange accents (`#c94a0c`), dark is black with blue accents (`#5b8cff`). Tokens live at the top of `entrypoints/form/form.css` (the options page imports them); the in-page panel frame in `entrypoints/bubble.content.ts` matches.
- **Voice:** quick noting. "Quick-note every job application to Notion, right from the posting."
- **Files:** source in `lib/brand.ts`. `npm run assets` writes `public/icon/{16,32,48,128}.png` (the 16px one is redrawn to sit on whole pixels) and `assets/store/` (440×280 promo tile, 1400×560 marquee, 1280×800 screenshot, for a Chrome Web Store listing if you ever publish).
