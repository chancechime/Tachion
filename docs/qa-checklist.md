# Manual QA checklist

Run this after each phase, with a real Notion token and database. Unit and end-to-end tests run against a mock; this list covers what only a real browser and workspace can show.

## Find jobs

- [x] Icon on a Google page and on a new tab: the form opens on **Find jobs**; on a posting it opens the entry form.
- [x] Search a position and location: results open in a new tab, from the ticked job sites only, with Google's date filter set.
- [x] Open a result and log it; Source matches the job site.

## Phase 1

- [x] Options → **Reset Tachion**: cancel once at each question, then go through with it. Setup opens with no token, and Notion is unchanged.
- [x] Setup with a real personal access token (notion.so/developers/tokens): your databases are listed without sharing anything, and a job saves.
- [x] Options: **Check token** with a wrong token shows "Notion rejected the token"; pasting a link to a database the integration isn't connected to shows the Connections hint.
- [x] Options → Databases → **Fields**: Default stage / tier / base dropdowns list that database's options.
- [x] Popup mode, Greenhouse posting: company, role, city and salary (when listed) are prefilled; Source = Direct; Website = company domain.
- [x] Form look follows the device, no setting: light = white with orange accents, dark = black with blue accents (form, options page, in-page panel); the company name is the large serif title under the link; picking a second role replaces the first (one role per application); ⌘↵ / Ctrl+Enter saves (shown in the footer).
- [x] Popup mode, Lever posting: company and role prefilled (title order "Company - Role").
- [x] Popup mode, Workday posting: role prefilled; company from the `*.myworkdayjobs.com` subdomain if nothing else.
- [x] LinkedIn (logged in, `/jobs/view/…` and `/jobs/search/?currentJobId=…`): company, role, city prefilled; Source = LinkedIn; Link saved as `https://www.linkedin.com/jobs/view/<id>/`.
- [x] Indeed: Source = Indeed; Link saved as `…/viewjob?jk=<id>`.
- [x] Position/Role combobox: typing filters the full option list quickly; arrow keys + Enter pick; Backspace removes the last chip; "Add “…”" creates a new option (dashed chip) that appears in Notion after Save.
- [x] Work type buttons and City combobox write to `Location ` (e.g. `Hybrid ` + `Austin`).
- [x] Popup drafts: edit a few fields, click the page (popup closes), reopen: edits are back with "Restored your unsaved edits"; _Start over_ returns to the prefilled values; X/Cancel/Esc discards the draft; after Save, reopening shows the prefilled form.
- [x] Circle: appears on a Greenhouse, Lever, Workday and Ashby posting, and on LinkedIn `/jobs/view/…` and `/jobs/search/?currentJobId=…`; not on the LinkedIn feed or Indeed search without a job open. Navigating within LinkedIn shows/hides it without a reload.
- [x] Circle → panel: form prefilled; clicking the page leaves the panel open; Save works; X closes; the circle becomes a green check.
- [x] Circle hide (×) and the options toggle both work.
- [x] Company careers page with an embedded Ashby posting (`…?ashby_jid=…`): the circle appears at the bottom right once the embed is on screen, not on the embedded job list; the form shows Link = `https://jobs.ashbyhq.com/<company>/<id>` and Website = the company domain; saving, then opening the same posting on jobs.ashbyhq.com shows the duplicate banner. Same with a Greenhouse embed (`?gh_jid=…`).
- [x] Same company page, toolbar icon instead of the circle: same Link and Website.
- [x] Save creates exactly one row with every column filled as shown; "Open in Notion" opens it.
- [x] Reopen the same posting: duplicate banner with date and link; **Save anyway** → **Confirm** required.
- [x] On that banner, pick another stage and press **Update stage**: only the stage changes in Notion, the banner shows the new one, typed values stay and the daily count doesn't move. Also try a tracker whose Stage is a select, and turn off Wi-Fi to see the error in the banner.
- [x] Resume follows the job title (e.g. a help desk posting → SUPPORT); a title no rule covers (e.g. Software Engineer) → the last one saved.
- [x] Adding a role like "Data Analyst" moves Resume to DATA; after picking a resume by hand, changing roles leaves it alone.
- [x] A posting with hourly pay (e.g. "$24–$28 per hour"): Salary stays empty, Notes says `Pay: $24–$28/hour`. A posting with yearly pay: Salary is the low end, Notes has the range.
- [x] A careers page with no structured data and a "Company · City, ST · Remote" line under the title: company, city and work type fill in.
- [x] City: a Lever/Ashby posting showing only "Seattle" fills Seattle; a LinkedIn posting at "Redmond, WA" picks your existing Redmond option (no new "Redmond"); "Remote – Texas" picks Texas; "Remote (United States)" leaves City empty.
- [x] A staffing-agency posting that names its client: Company is the client, Source is Agency.
- [x] A posting with JSON-LD benefits or employment type (many Greenhouse/Ashby pages): Notes has Benefits and Schedule lines.
- [x] Split mode, recent Chrome: icon click opens the form in Chrome's Split View to the right of the posting; Save closes the form tab and the split; clicking the icon on another tab replaces the old form.
- [x] Split mode, posting tab already in a Split View: falls back to the window split.
- [x] Split mode, Dia/Edge (window fallback): icon click resizes the window to the left 2/3 and opens the form on the right 1/3; closing the form restores the window (including maximized); saving restores and closes after ~1.5 s.
- [x] Split mode with the form already open: clicking the icon on another tab points the form at that tab.
- [x] Split mode in macOS fullscreen: no resize, the form shows the fullscreen note.
- [x] A `chrome://` page or the Web Store: the form opens with defaults only, no error.
- [x] Network check: DevTools for the service worker shows requests only to `api.notion.com`.

## Keyboard shortcut

- [x] On a posting, Alt+J (Mac: ⌃⇧J) opens the popup, prefilled; in split mode it opens the split, both built-in and window style.
- [x] Options → Display shows the current shortcut; **Change shortcut** opens the browser's shortcuts page. Change it, then clear it, returning to options each time: options shows the new keys, then "No shortcut is set".

## Phase 2 (Claude)

- [x] Options: paste the Anthropic key; a wrong key makes **Fill with Claude** show "Anthropic rejected the API key".
- [x] Auto-run on: opening the form on a posting shows "Claude is reading the posting…", then "Claude filled …"; each filled field has a sparkle after its label (tooltip "Filled by Claude").
- [x] Auto-run off: nothing is sent until **Fill with Claude** is pressed.
- [x] Editing a field with a sparkle removes it; a field you typed in before Claude finished keeps your value.
- [x] A posting with no structured data (e.g. a company careers page or a LinkedIn post): company, role and city come from Claude.
- [x] Role and City: Claude picks an existing option (solid chip) when your list has it, e.g. a slightly different spelling of a role you've logged before.
- [x] Hourly pay or pay in another currency: Salary stays empty; Notes mentions the pay.
- [x] Agency / staffing post: Company is the hiring company when the post names it, not the agency.
- [x] Resume suggestion matches the role type (support, data, product, admin, general).
- [x] Notes has short Pay / Benefits / Schedule / Must-haves lines and stays under ~600 characters.
- [x] Reopening a posting with a restored draft doesn't call Claude again.
- [x] Nothing reaches Notion until Save; the saved row matches what the form showed.
- [x] Network check: the service worker only talks to `api.notion.com` and `api.anthropic.com`.

## Any tracker (setup, several databases)

- [x] Fresh install: the setup tab opens. A wrong token shows "Notion rejected the token"; the right one shows "Connected to “workspace”".
- [x] Choose a tracker with nothing shared: the list says so; after sharing the database (••• → Connections) and **refresh**, it appears.
- [x] Create a tracker in a shared page: the new database appears in Notion with Company … Resume columns; every field matches; Default stage is Applied.
- [x] A database with other column names (e.g. Employer, Job Title as text, Status as status, separate City and Remote columns): fields are guessed right; unmatched fields are hidden in the form; the saved row has values in the right columns.
- [x] A Stage column that is a select (not a status) saves fine.
- [x] Source / Resume (and Stage when it's a select): **Add new…** at the bottom of the dropdown takes a typed value, shows it as "(new)", and the saved row has the new option in Notion. A status Stage has no **Add new…**.
- [x] Setup moves on by itself after **Check token** succeeds and after a database is connected.
- [x] Nothing shared yet: **Choose a tracker** shows the step-by-step sharing guide; after sharing in Notion and switching back to the tab, the list fills in without pressing anything.
- [x] Last setup step: a wrong Anthropic key shows "Anthropic rejected the API key" and isn't saved; a working one shows "Key works" and Claude runs on the next posting.
- [x] Resume: a select called Resume / CV / Track is matched and shown under that name; options like "Data CV" or "PM resume" are picked from the job title; with Resume set to Not used the form has no such field.
- [x] Rename a matched column in Notion: the form shows "column “…” is gone" with **Fix in options**.
- [x] Options → Databases: add a second database; drag the handles (mouse) and with the keyboard (focus the handle, Space, ↑/↓, Space) to reorder; the form's dropdown follows.
- [x] Drag the field handles: the form shows fields in that order (Company always on top).
- [x] Untick a field (e.g. Resume): it leaves the form, the field beside it (Salary) takes the whole row, and the saved row has no value in that column; ticking it back on needs no re-matching.
- [x] Switch database in the form: typed values stay, the duplicate check runs in the new database, the next posting opens on the same database.
- [x] Existing install (one database from before): it still logs to it with no setup; its fields are matched automatically.

## Tile layout

- [x] Existing install, before touching anything: same fields, order and widths as before the update (Role, Work type, City, Tier and Notes across; the rest in pairs).
- [x] **Edit layout** in the popup, the split view and the in-page panel: tiles can be dragged, corners resize them, dragging near the top or bottom edge scrolls, and the panel stays at the bottom.
- [x] Popup: change a size, then click the page without pressing **Done**; reopen: the size is kept, and so is anything typed before.
- [x] Popup: Esc in edit mode goes back to the form and doesn't close the popup.
- [x] Resize a tile in the right column by pulling its corner past the edge of the popup.
- [x] Light and dark: tiles, previews, sparkles and the dashed space are easy to read.
- [x] Keyboard only: Tab to **Edit layout**, Enter, arrows and 1–3 on a tile, Enter to select one, Tab on to its column and **Hide**, Esc. With VoiceOver, size and position changes are spoken.
- [x] Move Source to another select column, save an entry: the value is in the new column in Notion.
- [x] Two trackers: each keeps its own layout, also when switching while editing.
- [x] Role and City lists open over the tiles below and aren't cut off.
- [x] System setting "Reduce motion" on: tiles jump to their places instead of sliding, the pay bar and the Saved check are simply there, and only short fades remain.
- [x] Existing install: same sizes as before, and **Try the visual layout** once above **Edit layout**. Accept: Salary and Stage take a full row, Follow-up is Tall; **Undo** puts it back. It never returns after either answer.
- [x] New install or newly added database: starts with the visual layout, no offer.
- [x] **Reset layout** and **Hide**: Undo works by mouse and with ⌘Z / Ctrl+Z, and leaves after 5 seconds.
- [x] Drag a tile and let go, then grab it again before it settles: it follows from where it is, without a jump.
- [x] Press **Done** and type at once: nothing gets in the way while the panel leaves.
- [x] Salary at Full row and Tall on a posting with a pay range: the bar matches the Pay line in Notes. Click anywhere on the tile and type: the amount is replaced, and the line on the bar moves to it.
- [x] Edit the posting's lowest or highest pay in Salary: the Pay line in Notes changes, and the rest of the line stays. Edit the Pay line: Salary follows.
- [x] On a real posting with bullet points, type the start of one in Notes: Tab adds the rest, ⌘Z takes it back, and Tab moves on when nothing is offered. Menus and other jobs on the page are never offered.
- [x] Stage at Full row: click steps, use the arrow keys, and check the stage saved in Notion. Rejected turns the track gray.
- [x] VoiceOver: Stage at Full row reads as a group of radio buttons; the pay bar reads as its amounts.
- [x] On a touch screen: steps, chips and corners are easy to hit.

## Daily counter

- [x] First save of the day: the Saved screen says "First one today. Nice start!" and the header shows "1 today".
- [x] Each later save raises the count by one; at 5 and 10 the wording changes.
- [x] The Saved screen shows the all-time total ("1 application in all", then "2 applications in all"); hovering the header pill shows today's count and the total.
- [x] Duplicate banner, close without confirming: the count doesn't change.
- [x] Next day (or change the computer's date): the header pill is gone until the first save, which shows 1 again.
- [x] Two forms open (popup and circle panel): saving in one updates the pill in the other.

## Outreach contacts

- [x] Setup, last step, after **Reset Tachion**: **I already have one** finds your contacts database, or opens the list.
- [x] Options → Outreach: a contacts database appears once shared with the integration (••• → Connections); choosing it shows "Linked to your tracker through “Application”".
- [x] Options → Outreach → **Create a contacts database**: it appears in the chosen page with its Status and Type choices in color, Company links to the tracker, and the tracker has a new Contacts column. The same on setup's last step.
- [x] Save a job, then **Add a contact**: company is filled in; Status Sent fills Sent on (today) and Follow up on (7 days later); the saved row in Notion links to the job, and the job's row links back.
- [x] Type "Ana Ruiz, recruiter" in the job's Contact and save: the button says **Add Ana Ruiz to contacts** and opens with name and type filled in. Nothing is in the contacts database until **Save contact**.
- [x] LinkedIn: type only the end of a profile's address; it becomes the full link when you leave the box, and the link opens the right profile.
- [x] Places: type "Spok" in City: Spokane is offered as new. In options → Places, check a state and a city and press **Add to Notion**: the city is in the Location dropdown, and every option that was there before still is, with its color, on the rows that use it.
- [x] Places abroad (on a copy of your tracker): check a Canadian province and another country, select all cities of one and add them. Every old option is still there, and the form suggests the new cities.
- [x] Setup: the Defaults step has **Ask to save after I apply**, and the last step lists Edit layout, Find jobs, Notes and the keyboard shortcut.
- [x] Popup mode: type a name, click the page to copy a LinkedIn link (popup closes), reopen on the same posting, **Add a contact** on the banner: the name is still there.
- [x] Split mode: the form stays open after saving a job; **Done** closes it and restores the window.

## Notice when you've applied

The first three matter most. Do them with jobs you really are applying to.

- [x] Apply on a Greenhouse posting: the "Applied?" card appears with the right company and role; **Save** adds one row that matches the form's.
- [x] Same on Lever (posting → Apply → Submit).
- [x] Same on Ashby, where the form is replaced on the same page.
- [x] Apply through a Greenhouse or Ashby form embedded on a company site: the card appears in view; Website is the company's domain.
- [x] Close the card (× or Esc), reload the confirmation: it stays closed.
- [x] Submit with a required field empty, or let the application fail: no card.
- [x] Your list of applications on my.greenhouse.io, and an old confirmation link opened from email: no card.
- [x] A job you logged before applying: the card says "Already logged" and adds nothing.
- [x] **Edit first**: the form opens with the job's details, not "Thank you for applying".
- [x] Options → Job sites: "Ask to save after I apply" is on, Greenhouse and Lever under "Save without asking" are off. With the card off, nothing appears.
- [x] Greenhouse ticked: applying logs at once; the notice says "Logged"; **Undo** puts the page in Notion's trash and lowers the daily count.
- [x] Greenhouse ticked, network off when the confirmation shows: the card asks instead; Save works once you're back online.
- [x] Light and dark: white with orange, black with blue. The card doesn't cover the circle and hides while the panel is open.
- [x] VoiceOver reads the card when it appears; Tab reaches its buttons.

## Release ZIPs (GitHub Releases)

- [x] Chromium ZIP, unzipped, loads in Chrome and Dia; Edge ZIP loads in Edge. The ID is `inggoplijmejjdmjoalodknmnkppcafc` in each.
- [x] Replace the folder's contents with a newer ZIP and click reload: the token and trackers are still there.
- [x] Firefox: load `manifest.json` from `about:debugging`; setup opens. Save a job from the popup, the circle's panel and Split window; closing the form restores the window.
- [x] Firefox: Options → **Change shortcut** opens the add-on shortcuts page.
