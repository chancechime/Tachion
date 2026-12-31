import { describe, expect, it } from 'vitest';
import {
  autoMap,
  columnsFor,
  DEFAULT_ORDER,
  locationOptions,
  mapProblems,
  normalizeOrder,
  resolveMap,
  shownMap,
} from '@/lib/fields';
import { toNotionProperties, EMPTY_FORM, type FormValues } from '@/lib/map';
import { normalizeSchema } from '@/lib/notion';
import type { NormalizedSchema } from '@/lib/schema';
import { migrateSettings, DEFAULT_SETTINGS, newTrackerDb } from '@/lib/storage';
import { VISUAL_SIZES } from '@/lib/tiles';
import { TRACKER_PROPERTIES } from '@/lib/template';
import { AUTHOR_MAP } from './helpers';

const prop = (type: string, options: string[] = []) => ({ type, options });

/** The author's tracker: column names with trailing spaces, Location holding work types and cities. */
const author: NormalizedSchema = {
  dataSourceId: 'ds-author',
  title: 'Job Application Tracker',
  fetchedAt: 0,
  properties: {
    'Company ': prop('title'),
    'Position/Role': prop('multi_select', ['Product Manager']),
    Link: prop('url'),
    Website: prop('rich_text'),
    'Date Applied ': prop('date'),
    'Interview Stage ': prop('status', ['Applied ', 'Offer ']),
    Source: prop('select', ['LinkedIn', 'Direct']),
    'Location ': prop('multi_select', ['Hybrid ', 'Remote ', 'On-site ', 'Austin']),
    Salary: prop('number'),
    Base: prop('select', ['DATA', 'GENERAL']),
    Tier: prop('select', ['1 Want']),
    'Follow-up': prop('date'),
    Contact: prop('rich_text'),
    'Notes/ Comments/ Benefits': prop('rich_text'),
  },
};

/** Someone else's tracker: other names, a status called Status, separate city and remote columns. */
const foreign: NormalizedSchema = {
  dataSourceId: 'ds-foreign',
  title: 'Applications',
  fetchedAt: 0,
  properties: {
    Employer: prop('title'),
    'Job Title': prop('rich_text'),
    URL: prop('url'),
    Status: prop('status', ['Not started', 'Applied', 'Interview']),
    City: prop('rich_text'),
    'Remote?': prop('select', ['Remote', 'Hybrid', 'Onsite']),
    Applied: prop('date'),
    Pay: prop('number'),
    'Recruiter email': prop('email'),
    Comments: prop('rich_text'),
    Rating: prop('number'),
  },
};

describe('autoMap', () => {
  it('matches every field of the author’s tracker to its exact column', () => {
    expect(autoMap(author)).toEqual(AUTHOR_MAP);
  });

  it('matches another tracker by synonyms and types', () => {
    expect(autoMap(foreign)).toEqual({
      company: 'Employer',
      role: 'Job Title',
      link: 'URL',
      stage: 'Status',
      city: 'City',
      workType: 'Remote?',
      dateApplied: 'Applied',
      salary: 'Pay',
      contact: 'Recruiter email',
      notes: 'Comments',
    });
  });

  it('matches a tracker Tachion creates, with Work type sharing Location', () => {
    const created = normalizeSchema({
      id: 'ds-new',
      properties: Object.fromEntries(
        Object.entries(TRACKER_PROPERTIES).map(([name, cfg]) => {
          const type = Object.keys(cfg)[0]!;
          return [name, { type, ...cfg }];
        }),
      ),
    });
    expect(autoMap(created)).toEqual({
      company: 'Company',
      role: 'Position',
      link: 'Link',
      website: 'Website',
      dateApplied: 'Date applied',
      stage: 'Stage',
      source: 'Source',
      workType: 'Location',
      city: 'Location',
      salary: 'Salary',
      base: 'Resume',
      tier: 'Tier',
      followUp: 'Follow-up',
      contact: 'Contact',
      notes: 'Notes',
    });
  });

  it('never maps a column of the wrong type', () => {
    const odd: NormalizedSchema = {
      ...foreign,
      properties: { Name: prop('title'), Link: prop('rich_text'), Salary: prop('select') },
    };
    expect(autoMap(odd)).toEqual({ company: 'Name' });
  });
});

describe('mapProblems and helpers', () => {
  it('reports unmatched required fields and columns that are gone or retyped', () => {
    expect(
      mapProblems(
        { link: 'Link', salary: 'Pay', notes: 'Gone' },
        {
          ...foreign,
          properties: { ...foreign.properties, Link: prop('url'), Pay: prop('rich_text') },
        },
      ),
    ).toEqual(['Company isn’t matched to a column', 'Notes: column “Gone” is gone']);
    expect(mapProblems({ company: 'Employer', link: 'Status' }, foreign)).toEqual([
      'Link: column “Status” is now a status',
    ]);
    expect(mapProblems(AUTHOR_MAP, author)).toEqual([]);
  });

  it('lists only columns of allowed types', () => {
    expect(columnsFor('stage', foreign)).toEqual(['Status', 'Remote?']);
    expect(columnsFor('salary', foreign)).toEqual([
      'Job Title',
      'City',
      'Pay',
      'Comments',
      'Rating',
    ]);
  });

  it('splits a shared location column; separate columns keep their own options', () => {
    expect(locationOptions(author, AUTHOR_MAP)).toEqual({
      workTypes: ['Hybrid ', 'Remote ', 'On-site '],
      cities: ['Austin'],
    });
    expect(locationOptions(foreign, autoMap(foreign))).toEqual({
      workTypes: ['Remote', 'Hybrid', 'Onsite'],
      cities: [],
    });
    // A text work type column offers the standard three.
    expect(locationOptions(foreign, { workType: 'Job Title', city: 'City' }).workTypes).toEqual([
      'Hybrid',
      'Remote',
      'On-site',
    ]);
  });

  it('keeps a stored map; guesses only when nothing is stored', () => {
    expect(resolveMap({ company: 'X' }, author)).toEqual({ company: 'X' });
    expect(resolveMap({}, author)).toEqual(AUTHOR_MAP);
    expect(resolveMap(undefined, null)).toEqual({});
  });

  it('completes and cleans a saved field order', () => {
    expect(normalizeOrder(['notes', 'role'])).toEqual([
      'notes',
      'role',
      ...DEFAULT_ORDER.filter((k) => k !== 'notes' && k !== 'role'),
    ]);
    expect(normalizeOrder(['company' as never, 'bogus' as never])).toEqual(DEFAULT_ORDER);
  });
});

describe('toNotionProperties with another tracker', () => {
  const values: FormValues = {
    ...EMPTY_FORM,
    company: 'Contoso',
    roles: ['Data Analyst'],
    link: 'https://jobs.example/1',
    website: 'contoso.example',
    stage: 'Applied',
    workType: 'Remote',
    cities: ['Seattle'],
    salary: '$90,000',
    contact: 'jane@contoso.example',
    notes: 'Health',
    dateApplied: '2026-12-18',
    base: 'DATA',
  };

  it('writes each value in its column’s shape and skips unused fields', () => {
    expect(toNotionProperties(values, autoMap(foreign), foreign)).toEqual({
      Employer: { title: [{ type: 'text', text: { content: 'Contoso' } }] },
      'Job Title': { rich_text: [{ type: 'text', text: { content: 'Data Analyst' } }] },
      URL: { url: 'https://jobs.example/1' },
      Status: { status: { name: 'Applied' } },
      'Remote?': { select: { name: 'Remote' } },
      City: { rich_text: [{ type: 'text', text: { content: 'Seattle' } }] },
      Applied: { date: { start: '2026-12-18' } },
      Pay: { number: 90000 },
      'Recruiter email': { email: 'jane@contoso.example' },
      Comments: { rich_text: [{ type: 'text', text: { content: 'Health' } }] },
    });
  });

  it('writes Stage as a select when the column is a select, Website as a URL', () => {
    const schema: NormalizedSchema = {
      ...foreign,
      properties: {
        Company: prop('title'),
        Link: prop('url'),
        Stage: prop('select', ['Applied']),
        Website: prop('url'),
      },
    };
    expect(toNotionProperties(values, autoMap(schema), schema)).toMatchObject({
      Stage: { select: { name: 'Applied' } },
      Website: { url: 'contoso.example' },
    });
  });

  it('leaves out columns the database no longer has', () => {
    const props = toNotionProperties(values, { ...autoMap(foreign), notes: 'Deleted' }, foreign);
    expect(props).not.toHaveProperty('Deleted');
  });
});

describe('migrateSettings', () => {
  it('turns one database ID and global defaults into a database entry', () => {
    const s = migrateSettings({
      notionToken: 't',
      dataSourceId: 'ds-old',
      defaultStage: 'Applied ',
      defaultTier: '2 Reachable',
      defaultBase: 'GENERAL',
      followUpDays: 5,
    } as never);
    expect(s.activeDb).toBe('ds-old');
    expect(s.databases).toEqual([
      {
        dataSourceId: 'ds-old',
        title: '',
        map: {},
        fieldOrder: DEFAULT_ORDER,
        hidden: [],
        sizes: {},
        defaultStage: 'Applied ',
        defaultTier: '2 Reachable',
        defaultBase: 'GENERAL',
      },
    ]);
    expect(s.followUpDays).toBe(5);
    expect(s).not.toHaveProperty('dataSourceId');
  });

  it('starts new databases on the visual sizes and leaves stored ones alone', () => {
    expect(newTrackerDb('new').sizes).toEqual(VISUAL_SIZES);
    const sizesOf = (extra: object) =>
      migrateSettings({ databases: [{ dataSourceId: 'a', title: 'A', ...extra } as never] })
        .databases[0]!.sizes;
    expect(sizesOf({})).toEqual({});
    expect(sizesOf({ sizes: { salary: 'tall' } })).toEqual({ salary: 'tall' });
  });

  it('offers the visual layout only to existing installs that never changed a size', () => {
    const offer = (stored: object) => migrateSettings(stored as never).layoutOffer;
    const a = { dataSourceId: 'a', title: 'A' };
    expect(offer({ databases: [a] })).toBe('pending');
    expect(offer({ dataSourceId: 'ds-old' })).toBe('pending');
    expect(offer({ databases: [a, { ...a, sizes: { salary: 'tall' } }] })).toBe('done');
    expect(offer({ databases: [a], layoutOffer: 'done' })).toBe('done');
    // New installs: nothing stored, or only a token.
    expect(offer({})).toBe('done');
    expect(offer({ notionToken: 't' })).toBe('done');
  });

  it('starts empty with no database and points activeDb at an existing one', () => {
    expect(migrateSettings({})).toEqual(DEFAULT_SETTINGS);
    const s = migrateSettings({
      activeDb: 'gone',
      databases: [{ dataSourceId: 'a', title: 'A' } as never],
    });
    expect(s.activeDb).toBe('a');
    expect(s.databases[0]!.fieldOrder).toEqual(DEFAULT_ORDER);
  });
});

describe('resume column under other names', () => {
  it.each(['Resume', 'CV', 'Resume used', 'Track', 'Base'])('maps a select called %s', (name) => {
    const schema: NormalizedSchema = {
      ...foreign,
      properties: { Company: prop('title'), Link: prop('url'), [name]: prop('select', ['A']) },
    };
    expect(autoMap(schema).base).toBe(name);
  });

  it('leaves it unused when there is no such column (one resume)', () => {
    expect(autoMap(foreign).base).toBeUndefined();
  });
});

describe('ticked-off fields', () => {
  it('drops ticked-off fields from the map, never Company or Link', () => {
    const m = shownMap(AUTHOR_MAP, ['base', 'tier', 'company', 'link']);
    expect(m.base).toBeUndefined();
    expect(m.tier).toBeUndefined();
    expect(m.company).toBe('Company ');
    expect(m.link).toBe('Link');
    expect(shownMap(AUTHOR_MAP)).toEqual(AUTHOR_MAP);
  });
});
