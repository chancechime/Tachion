/**
 * Columns of a tracker Tachion creates in Notion. Names match the field synonyms in
 * lib/fields.ts, so the new database maps itself. Stage is a select: the API can create
 * status columns only with Notion's default options (Not started / In progress / Done).
 */
type Color = 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red';

/** Options with their Notion colors, which the form shows too. */
const options = (colors: Record<string, Color>) => ({
  options: Object.entries(colors).map(([name, color]) => ({ name, color })),
});

export const TRACKER_TITLE = 'Job Applications';

export const DEFAULT_STAGE = 'Applied';

export const TRACKER_PROPERTIES: Record<string, Record<string, unknown>> = {
  Company: { title: {} },
  Position: { multi_select: options({}) },
  Link: { url: {} },
  Website: { url: {} },
  'Date applied': { date: {} },
  Stage: {
    select: options({
      [DEFAULT_STAGE]: 'blue',
      Interviewing: 'purple',
      Offer: 'green',
      Rejected: 'red',
      Ghosted: 'gray',
      Withdrawn: 'brown',
    }),
  },
  Source: {
    select: options({
      LinkedIn: 'blue',
      Indeed: 'purple',
      Handshake: 'yellow',
      Direct: 'green',
      Agency: 'orange',
      Referral: 'pink',
    }),
  },
  Location: { multi_select: options({ Remote: 'green', Hybrid: 'yellow', 'On-site': 'blue' }) },
  Salary: { number: { format: 'dollar' } },
  Tier: { select: options({ '1 Want': 'green', '2 Reachable': 'blue', '3 Stretch': 'orange' }) },
  'Follow-up': { date: {} },
  Contact: { rich_text: {} },
  Notes: { rich_text: {} },
  // Which resume you sent. A starter option; add your own in the form ("Add new…") or in Notion.
  Resume: { select: options({ General: 'gray' }) },
};

export const CONTACTS_TITLE = 'Contacts';

/**
 * Columns of a contacts database Tachion creates, named so lib/contacts.ts finds them. Company is
 * a two-way link to the tracker: it shows the job's company, and the tracker gets a Contacts
 * column, unless one of its columns (`taken`) has that name; then Notion names it.
 */
export function contactsProperties(
  trackerId: string,
  taken: string[] = [],
): Record<string, Record<string, unknown>> {
  const free = !taken.some((name) => name.trim().toLowerCase() === CONTACTS_TITLE.toLowerCase());
  return {
    Name: { title: {} },
    Company: {
      relation: {
        data_source_id: trackerId,
        type: 'dual_property',
        dual_property: free ? { synced_property_name: CONTACTS_TITLE } : {},
      },
    },
    Status: {
      // The first three set the dates in the form (applyStatus).
      select: options({ 'To contact': 'gray', Drafted: 'yellow', Sent: 'blue', Replied: 'green' }),
    },
    'Sent on': { date: {} },
    'Follow up on': { date: {} },
    Type: {
      select: options({
        Recruiter: 'blue',
        'Agency recruiter': 'purple',
        'Hiring manager': 'red',
        'Personal referral': 'green',
        'Employee referral': 'yellow',
        Alumni: 'orange',
        Other: 'gray',
      }),
    },
    LinkedIn: { url: {} },
    Email: { email: {} },
    'Job title': { rich_text: {} },
  };
}
