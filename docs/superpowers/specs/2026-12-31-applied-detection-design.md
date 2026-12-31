# Notice when you've applied: design

Planned for release 0.3. Sites: Greenhouse, Lever, Ashby. Built before the review, so the choices that are yours to overrule are listed near the end.

## What it does

After an application goes through, a small "Applied?" card appears in the page corner with the company and role. **Save** writes the same row the form would. Nothing is written without it.

On Greenhouse and Lever you can switch a site to silent logging (off by default). Then the row is written at once and a "Logged" notice with **Undo** appears. Claude is never called.

## How it works

1. **On a posting,** the content script sends what the extractor read to the background, which keeps it in session storage under the tab and the posting's key (`greenhouse:<job id>`, `lever:<posting id>`, `ashby:<posting id>`). It expires after 24 hours, the same as drafts, and goes when the browser quits. No request is made.
2. **On a confirmation,** the content script sends the page's address. The background looks for that posting, seen earlier **in this tab**. If there is none, nothing happens.
3. **The background builds the row** from the remembered posting with the form's own functions (`buildInitialValues`, `validateForm`, `toNotionProperties`), the active tracker's columns, hidden fields and defaults, and any unsaved edits you left in the form for that posting. It runs the duplicate check.
4. **The answer is one view:** ask, already logged, open the form (something is missing), logged, or nothing.

Why remember the posting: on a real Greenhouse confirmation page the extractor reads the role as "Thank you for applying". The form opened on such a page now also gets the remembered posting.

| Navigation                             | Handling                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Full page load (Lever)                 | The posting is in session storage, so it survives                                                                    |
| In-page navigation (Greenhouse, Ashby) | Location changes and page changes are watched                                                                        |
| Form embedded on a company site        | The script runs in the iframe; the tab ID ties posting and confirmation together, and the company page gives Website |

Code: `lib/applied.ts` (rules and matching), `lib/applied-service.ts` (background), `lib/applied-watch.ts` and `lib/applied-ui.ts` (page), `components/AppliedSettings.tsx` (options).

## Approaches considered

- **Page text alone** ("thank you for applying"): rejected. Postings, emails quoted on pages and "My applications" lists contain it, and companies can change the message.
- **Watching the submit button or the network request:** rejected. A click isn't a sent application (validation errors, captchas), and watching requests needs a much wider permission.
- **Address plus page element, with the posting seen in the same tab (chosen):** no new permission, and every part has to agree.

## Signals

"Confirmed" means the address or element was seen on a live public page or in the site's own shipped code on 2026-12-31. **No application was sent, so none of this has been watched happening after a real submit.** That is a manual check in `docs/qa-checklist.md`.

| Site       | Signal                                                                                                       | Status            | Source                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------- |
| Greenhouse | Address `/<board>/jobs/<id>/confirmation`                                                                    | Confirmed         | Live page; the posting's own data has `"confirmationPath"` with this address |
| Greenhouse | Embedded form: `/embed/job_app/confirmation?for=<board>&token=<id>`                                          | Confirmed         | Live page                                                                    |
| Greenhouse | Element `.confirmation`                                                                                      | Confirmed         | Both live pages                                                              |
| Greenhouse | Element `#application_confirmation` on older boards                                                          | Unverified        | Another project's code (salman-sayeed/applicliq)                             |
| Greenhouse | Submitting moves to the confirmation without a reload                                                        | Unverified        | The page's structure suggests it; both cases are handled                     |
| Lever      | Address `/<company>/<id>/thanks`                                                                             | Confirmed         | Live page                                                                    |
| Lever      | Element `[data-qa="msg-submit-success"]` ("Application submitted!")                                          | Confirmed         | Live page                                                                    |
| Lever      | Enterprise customers can send people to their own page instead                                               | Confirmed         | Lever help: "Tracking conversions from custom job sites". Not detected       |
| Ashby      | Element `.ashby-application-form-success-container` replaces the form, same address                          | Confirmed in code | Ashby's public CSS reference and its shipped script                          |
| Ashby      | Failed or blocked applications use other elements (`…-failure-container`, `…-blocked-application-container`) | Confirmed in code | Same                                                                         |

The Greenhouse and Lever confirmation addresses open for anyone, applied or not. That is why the address is never enough.

### Not built

All unverified, from other projects' code or from general knowledge:

| Site                | What was found                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday             | No public source found. Needs a signed-in account and changes page without reloading; each company has its own host. Look at the page after a real application                     |
| LinkedIn Easy Apply | A dialog saying "Your application was sent to <company>". Text only, and translated with the interface                                                                             |
| Indeed              | The form runs on `smartapply.indeed.com`, and the last step's address contains `post-apply`. The posting is on another address, often another tab, so matching by tab isn't enough |

## False-positive guards

- The address must be a single posting on a supported site. "My applications" pages, job lists and other sites never match.
- Page wording is never a signal.
- Address **and** element are both required on Greenhouse and Lever. Ashby has only the element, and only counts when the posting was seen first.
- The same posting must have been open in the same tab within 24 hours.
- Going back to an old confirmation page doesn't count.
- One answer per posting: once dismissed, saved or undone it stays quiet until the browser quits.

## Not logging twice

Work on one posting runs one step at a time. Before the row is written, a "saving" mark goes into session storage. A second frame or a reload finds the finished row. If the browser stopped the background halfway, the mark is still there, and the card asks instead of writing again, because Notion may or may not have the row. The duplicate check always runs right before writing.

## When something fails

| Situation                                                | Result                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------ |
| Not set up, Company missing, or Company/Link column gone | Card offers the form; no partial row                                     |
| Duplicate check fails while silent                       | Falls back to the card, with the reason                                  |
| Saving fails                                             | Card stays with the error; Save tries again, after a new duplicate check |
| Undo fails                                               | Notice stays with the error, and Undo can be pressed again               |
| A site changes its page                                  | Nothing appears; the circle and toolbar form still work                  |

## Security

- Pages can't message the extension. The background also checks each message: it must come from a tab on the same site it talks about, and the save, dismiss and undo messages carry only the page's address, never values or a Notion page ID.
- Save works only after the card was offered. Undo archives only the page ID stored when silent logging made it.
- All other background messages are now accepted only from Tachion's own pages.
- The buttons ignore clicks made by the page's scripts.
- The card shows nothing from Notion that the site couldn't already know, except the date an earlier application was logged.
- What remains: the job site itself could fake its own confirmation. With silent logging on, that could write one row, for a posting you had open.

## Card

It sits above the circle, hides while the panel is open, and in an embedded form stays in the visible part. Theme follows the device. It doesn't take focus; a screen reader announces it, Tab reaches it and Esc closes it when focus is inside. It stays until closed.

## Your choices to review

1. The card is on by default, for all three sites.
2. **With the card off and silent logging on,** a silent log that can't finish still shows the card. The alternative is to miss the application without a word.
3. Link is the plain posting address, without `/apply` or `/application`. The form today keeps those endings when opened on such a page. The duplicate check looks for both.
4. Unsaved edits in the form are included when the card saves.
5. Undo is only on silent logs, not after pressing Save.
6. The Logged notice stays until closed; it doesn't fade.
7. A posting is remembered for 24 hours, and a dismissed one stays dismissed until the browser quits.
8. Ashby has no silent option yet.
9. If Tachion isn't set up, the card still appears and offers setup.
