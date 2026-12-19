/**
 * Columns of a tracker Tachion creates in Notion. Names match the field synonyms in
 * lib/fields.ts, so the new database maps itself. Stage is a select: the API can create
 * status columns only with Notion's default options (Not started / In progress / Done).
 */
const options = (names: string[]) => ({ options: names.map((name) => ({ name })) });

export const TRACKER_TITLE = 'Job Applications';

export const DEFAULT_STAGE = 'Applied';

export const TRACKER_PROPERTIES: Record<string, Record<string, unknown>> = {
  Company: { title: {} },
  Position: { multi_select: options([]) },
  Link: { url: {} },
  Website: { url: {} },
  'Date applied': { date: {} },
  Stage: {
    select: options([DEFAULT_STAGE, 'Interviewing', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn']),
  },
  Source: { select: options(['LinkedIn', 'Indeed', 'Handshake', 'Direct', 'Agency', 'Referral']) },
  Location: { multi_select: options(['Remote', 'Hybrid', 'On-site']) },
  Salary: { number: { format: 'dollar' } },
  Tier: { select: options(['1 Want', '2 Reachable', '3 Stretch']) },
  'Follow-up': { date: {} },
  Contact: { rich_text: {} },
  Notes: { rich_text: {} },
  // Which resume you sent. A starter option; add your own in the form ("Add new…") or in Notion.
  Resume: { select: options(['General']) },
};
