import { describe, expect, it } from 'vitest';
import {
  contactColumns,
  DEFAULT_CONTACT_STATUS,
  EMPTY_CONTACT,
  toContactProperties,
} from '@/lib/contacts';
import type { NormalizedSchema } from '@/lib/schema';
import { contactsProperties, TRACKER_PROPERTIES } from '@/lib/template';

type Column = Record<string, { options?: { name: string; color?: string }[] }>;
const optionsOf = (column: unknown) => Object.values(column as Column)[0]!.options ?? [];

/** What Notion gives back for the new database. */
const created = (): NormalizedSchema => ({
  dataSourceId: 'ds-people',
  title: 'Contacts',
  fetchedAt: 0,
  properties: Object.fromEntries(
    Object.entries(contactsProperties('ds-jobs')).map(([name, column]) => [
      name,
      {
        type: Object.keys(column)[0]!,
        options: optionsOf(column).map((o) => o.name),
        ...('relation' in column && { relatedTo: 'ds-jobs' }),
      },
    ]),
  ),
});

describe('contacts database', () => {
  it('has a column for everything the contact form asks, linked to the tracker', () => {
    expect(contactColumns(created(), 'ds-jobs')).toEqual({
      name: 'Name',
      application: 'Company',
      status: 'Status',
      sentOn: 'Sent on',
      followUp: 'Follow up on',
      type: 'Type',
      linkedin: 'LinkedIn',
      email: 'Email',
      jobTitle: 'Job title',
    });
    const row = toContactProperties(
      { ...EMPTY_CONTACT, name: 'Ana', company: 'Wingtip', type: 'Recruiter' },
      created(),
      'ds-jobs',
      'page-1',
    );
    expect(row.Company).toEqual({ relation: [{ id: 'page-1' }] });
  });

  it('comes with choices to pick from', () => {
    const names = (column: string) =>
      optionsOf(contactsProperties('ds-jobs')[column]).map((o) => o.name);
    // The names that set the dates (lib/contacts.ts).
    expect(names('Status')).toEqual([DEFAULT_CONTACT_STATUS, 'Drafted', 'Sent', 'Replied']);
    expect(names('Type')).toContain('Personal referral');
  });

  it('names the tracker’s side of the link, unless that name is taken', () => {
    const link = (taken?: string[]) => contactsProperties('ds-jobs', taken).Company;
    expect(link()).toEqual({
      relation: {
        data_source_id: 'ds-jobs',
        type: 'dual_property',
        dual_property: { synced_property_name: 'Contacts' },
      },
    });
    expect(link(['contacts '])).toMatchObject({ relation: { dual_property: {} } });
    expect(JSON.stringify(link(['contacts ']))).not.toContain('synced');
  });
});

it('every starting option has its own color within its column', () => {
  for (const columns of [TRACKER_PROPERTIES, contactsProperties('ds-jobs')])
    for (const [name, column] of Object.entries(columns)) {
      const colors = optionsOf(column).map((o) => o.color);
      expect(colors, name).not.toContain(undefined);
      expect(new Set(colors).size, name).toBe(colors.length);
    }
});
