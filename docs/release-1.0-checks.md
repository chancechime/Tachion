# 1.0 release checks

One run-through by hand, in order, about an hour. It covers the most important open items in the [full checklist](qa-checklist.md), using a real browser and your real Notion workspace.

Write down anything that doesn't match. To pass, every section needs every box ticked.

## Before you start

- [x] `npm run build`, then reload Tachion in `chrome://extensions`. (In Dia, open the same page.)
- [x] If your copy of Tachion was built before December 31, 2026, this one shows up as a second Tachion with empty settings, because its ID is now permanent. Go through setup again, then remove the old copy.
- [x] In Notion, have your tracker and your contacts database shared with the integration (**•••** → **Connections**).
- [x] Have four postings ready that you haven't logged: one LinkedIn, one Greenhouse, one Workday, and one with hourly pay.
- [x] Rows you save here are real. Put `TEST` in Notes so you can find and delete them at the end.

## 1. Icon and look (5 min)

- [x] **Light toolbar.** Set the computer to light mode and look at the toolbar. You see a blue briefcase with a T, clear at toolbar size, not blurry or cut off.
- [x] **Dark toolbar.** Switch to dark mode. The briefcase, including its handle, still stands out.
- [x] Do both in Dia and in Chrome.
- [x] **Form.** Open it in each mode. Light is white with orange; dark is black with blue. The small briefcase in the header is readable in both.
- [x] **Circle.** Open the Greenhouse posting. The circle in the bottom-right corner is blue with a white briefcase.

## 2. Log a job (10 min)

Set **Display** to **Popup** in options.

- [x] **Greenhouse.** Click the icon. Company, role and city are filled in, Source is Direct, and Date applied is today.
- [x] Add `TEST` to Notes and press **Save**. The Saved screen appears with today's count.
- [x] Press **Open in Notion**. There is exactly one new row and every column matches the form.
- [x] **Duplicate.** Click the icon on the same posting again. It says "Already logged" with the date and a link. The button says **Save anyway**, and one click only changes it to **Confirm: save duplicate**. Close without confirming: no second row, and the count hasn't changed.
- [x] **LinkedIn**, signed in, from a search results page with a job open. Company, role and city are filled in, Source is LinkedIn, and the link is `https://www.linkedin.com/jobs/view/…`.
- [x] **Unsaved edits.** Change the company there, click the page so the popup closes, and click the icon again. Your edit is back with "Restored your unsaved edits." **Start over** brings back the original.
- [x] **Workday.** Role and company are filled in.
- [x] **Hourly pay.** Salary is empty and Notes has a line like `Pay: $24–$28/hour`.

## 3. Circle and split (5 min)

- [x] **Circle.** On the Workday posting (not saved yet), click the circle. The form opens on the page. Click the page: it stays open. Save with `TEST` in Notes: the circle turns into a green check.
- [x] **Chrome split.** Set **Display** to **Split window** and **Split style** to **Built-in split**. Click the icon on a posting. The form opens to the right in Split View. If your Chrome doesn't have Split View, a separate window opens instead.
- [x] **Dia split.** Set **Split style** to **Window split**. Click the icon: the window moves to the left and the form opens on the right. Close the form: the window goes back to its old size.

## 4. Find jobs (5 min)

Set **Display** back to **Popup**.

- [x] Click the icon on a new tab, then on Google. Both open on **Find jobs**. On a posting, the icon opens the entry form.
- [x] Enter position `data analyst, business analyst`, location `Los Angeles, CA`, and tick **Greenhouse** and **Lever** only. Set **Posted** to **Week**. The search shown names both sites, both positions and "Los Angeles", without CA.
- [x] Press **Search Google**. Results open in a new tab, from those two sites only, with Google's past-week filter on.
- [x] Open the icon on Google again. Your last search is still there.
- [x] Open a result and click the icon. The entry form opens with that posting's details.
- [x] On a posting, change the company, press **Find jobs** in the header, then **Log a job**. Your edit is still there.

## 5. Outreach contacts (5 min)

- [x] Options → **Outreach**: choose your contacts database. It says "Linked to your tracker through …".
- [x] Type `Ana Ruiz, recruiter` in Contact on a posting you haven't logged, add `TEST` to Notes and save. Press **Add Ana Ruiz to contacts**. The name, type and job are already there.
- [x] In LinkedIn, type only the end of a real profile's address and leave the box. It becomes the full link, and the link opens that profile.
- [x] Set Status to **Sent**. Sent on becomes today and Follow up on becomes 7 days later.
- [x] **Leaving and coming back.** Click the page so the popup closes. Click the icon again and press **Add a contact** on the "Already logged" message. The contact is as you left it.
- [x] Press **Save contact**, then **Open in Notion**. The contact links to the job, and the job's row links back.
- [x] **Create a contacts database.** Set the contacts database to **Not used** and create one in a test page. Its Status and Type choices have colors, and your tracker has a new Contacts column. Delete that column and the test database, then choose your own database again.

## 6. Privacy and errors (5 min)

- [x] In `chrome://extensions`, open Tachion's **service worker**, then **Network**. Log a posting with no Anthropic key set (or with **Ask Claude automatically** off). Requests go only to `api.notion.com`.
- [x] Click the icon on the `chrome://extensions` page itself. It opens on **Find jobs** with no error message.
- [x] In options, enter a wrong Notion token and press **Check token**. It says "Notion rejected the token". Reload options: your working token is still saved.

## 7. New since 0.1

**Tile layout** (in the real toolbar popup; repeat the first two in split mode and the in-page panel)

- [x] Before changing anything, the form has the same field order and widths as before the update.
- [x] Type something in Contact. Press **Edit layout** below the last field, drag a tile, and pull Salary's corner down. The tile moves, Salary becomes Tall, and **Done** brings back what you typed.
- [x] While editing, click away so the popup closes. Reopen it: the new layout and your typed text are both there.
- [x] While editing, press Esc. Only edit mode ends; the popup stays open.
- [x] Without the mouse: Tab to a tile, press Enter, then the arrow keys and 1, 2 and 3. It moves and changes size.
- [x] Hide Tier, then add it back. Press **Reset layout**: order and sizes return to normal, and every field still has its Notion column.
- [x] Look at the form and edit mode in both light and dark.

**Keyboard shortcut**

- [x] On a posting, press Control+Shift+J (Alt+J on Windows). The form opens. Try it in popup and split modes.
- [x] Options shows that shortcut, and its button opens the browser's shortcuts page.

**All-time total**

- [x] Save a job. The Saved screen shows the total, one higher than before. Hovering over "N today" shows it too.

**Update stage**

- [x] Open a posting you already logged. The banner shows its stage as it is in Notion.
- [x] Choose another stage. Notion hasn't changed yet. Press **Update stage**: only that column changes in Notion.
- [x] Set the stage back.

**Pay and Notes**

- [x] On a posting that lists a pay range, change its minimum in Salary: the Pay line in Notes changes too. Change the Pay line: Salary follows.
- [x] Start a line in Notes that matches the posting. Tab accepts the gray suggestion; with none showing, Tab moves to the next field.

**After you apply** (needs a real application)

- [x] On Greenhouse, Lever or Ashby, open a posting and apply. The "Applied?" card appears once the application goes through, and **Save** adds one row.
- [x] If no card appears, note the site and the address of the confirmation page.

**Places** (try this on a copy of your tracker first: it changes the Location column's options)

- [x] In Notion, duplicate your tracker, share the copy with the integration and make it the default in Tachion. Note how many Location options it has.
- [x] Options → **Places**: check a state and two cities, and press **Add 2 places to Notion**. The Location column has exactly two more options. Every old one is still there with its color, and rows still show their locations.
- [x] Make your real tracker the default again and delete the copy.
- [x] On a posting, type the first letters of a city you don't have yet. It's suggested, marked "new".

**Setup**

- [x] Options → **Run setup again**, and go through each step. Everything it says matches what you see.

## Finish

- [x] In Notion, delete the rows with `TEST` in Notes and the test contact. The count in Tachion's header keeps the test saves.
- [x] Put your options back (display mode, theme).
- [x] Tick the matching items in the [full checklist](qa-checklist.md).

Tested on: \_\_\_\_ · Browsers and versions: \_\_\_\_ · Commit: \_\_\_\_
