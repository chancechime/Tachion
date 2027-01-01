import { describe, expect, it } from 'vitest';
import {
  applySentOn,
  applyStatus,
  cleanProfileUrl,
  contactColumns,
  contactFromText,
  EMPTY_CONTACT,
  findContactsDb,
  linkedFirst,
  toContactProperties,
  validateContact,
  type ContactValues,
} from '@/lib/contacts';
import { autoMap } from '@/lib/fields';
import { normalizeSchema } from '@/lib/notion';

const TRACKER = 'fff00000-0000-0000-0000-000000000001';

/** Shaped like a real contacts database, extra columns included. */
const contacts = normalizeSchema({
  id: 'contacts',
  title: [{ plain_text: 'References & Outreach' }],
  properties: {
    'Why this person': { type: 'rich_text', rich_text: {} },
    Message: { type: 'rich_text', rich_text: {} },
    Conversation: { type: 'date', date: {} },
    'Outreach plan': { type: 'select', select: { options: [{ name: 'Value note' }] } },
    Referrer: { type: 'relation', relation: { data_source_id: 'people' } },
    Application: { type: 'relation', relation: { data_source_id: TRACKER } },
    Name: { type: 'title', title: {} },
    'Job title': { type: 'rich_text', rich_text: {} },
    Company: { type: 'rich_text', rich_text: {} },
    LinkedIn: { type: 'url', url: {} },
    Email: { type: 'email', email: {} },
    Type: { type: 'select', select: { options: [{ name: 'Recruiter' }] } },
    Status: { type: 'status', status: { options: [{ name: 'To contact' }, { name: 'Sent' }] } },
    'Sent on': { type: 'date', date: {} },
    'Follow up on': { type: 'date', date: {} },
  },
});

const ada: ContactValues = {
  name: ' Ada Park ',
  jobTitle: 'Recruiter',
  company: 'Northwind',
  linkedin: 'https://www.linkedin.com/in/ada',
  email: 'ada@northwind.example',
  type: 'Recruiter',
  status: 'Sent',
  sentOn: '2026-12-23',
  followUp: '2026-12-30',
};

describe('contactColumns', () => {
  it('finds each column by name and type, and the relation that points at the tracker', () => {
    expect(contactColumns(contacts, TRACKER)).toEqual({
      name: 'Name',
      jobTitle: 'Job title',
      company: 'Company',
      linkedin: 'LinkedIn',
      email: 'Email',
      type: 'Type',
      status: 'Status',
      sentOn: 'Sent on',
      followUp: 'Follow up on',
      application: 'Application',
    });
  });

  it('matches the tracker ID with or without dashes', () => {
    expect(contactColumns(contacts, TRACKER.replace(/-/g, '')).application).toBe('Application');
  });

  it('has no application column when nothing points at this tracker', () => {
    expect(contactColumns(contacts, 'another-tracker').application).toBeUndefined();
  });
});

describe('toContactProperties', () => {
  it('writes every value in its column type and links the application', () => {
    expect(toContactProperties(ada, contacts, TRACKER, 'page-1')).toEqual({
      Name: { title: [{ type: 'text', text: { content: 'Ada Park' } }] },
      'Job title': { rich_text: [{ type: 'text', text: { content: 'Recruiter' } }] },
      Company: { rich_text: [{ type: 'text', text: { content: 'Northwind' } }] },
      LinkedIn: { url: 'https://www.linkedin.com/in/ada' },
      Email: { email: 'ada@northwind.example' },
      Type: { select: { name: 'Recruiter' } },
      Status: { status: { name: 'Sent' } },
      'Sent on': { date: { start: '2026-12-23' } },
      'Follow up on': { date: { start: '2026-12-30' } },
      Application: { relation: [{ id: 'page-1' }] },
    });
  });

  it('leaves empty values out', () => {
    const props = toContactProperties(
      { ...EMPTY_CONTACT, name: 'Ada' },
      contacts,
      TRACKER,
      'page-1',
    );
    expect(Object.keys(props).sort()).toEqual(['Application', 'Name']);
  });
});

describe('sent and follow-up dates', () => {
  it('marking a message Sent dates it today and follows up 7 days later', () => {
    const v = applyStatus(EMPTY_CONTACT, 'Sent', '2026-12-28');
    expect(v).toMatchObject({ status: 'Sent', sentOn: '2026-12-28', followUp: '2027-01-04' });
  });

  it('keeps a sent date that is already there', () => {
    const v = applyStatus({ ...EMPTY_CONTACT, sentOn: '2026-12-01' }, 'Sent', '2026-12-28');
    expect(v.sentOn).toBe('2026-12-01');
  });

  it('going back to an unsent status clears the dates it filled in', () => {
    const sent = applyStatus(EMPTY_CONTACT, 'Sent', '2026-12-28');
    expect(applyStatus(sent, 'To contact', '2026-12-28')).toEqual({
      ...EMPTY_CONTACT,
      status: 'To contact',
    });
  });

  it('moving on to Replied keeps the dates', () => {
    const sent = applyStatus(EMPTY_CONTACT, 'Sent', '2026-12-28');
    expect(applyStatus(sent, 'Replied', '2026-12-29').sentOn).toBe('2026-12-28');
  });

  it('changing the sent date moves the follow-up, unless it was set by hand', () => {
    const sent = applyStatus(EMPTY_CONTACT, 'Sent', '2026-12-28');
    expect(applySentOn(sent, '2026-12-20').followUp).toBe('2026-12-27');
    expect(applySentOn({ ...sent, followUp: '2027-02-01' }, '2026-12-20').followUp).toBe(
      '2027-02-01',
    );
    expect(applySentOn(sent, '').followUp).toBe('');
  });
});

describe('cleanProfileUrl', () => {
  const full = 'https://www.linkedin.com/in/chancechime';
  it.each([
    'chancechime',
    ' @chancechime ',
    'in/chancechime',
    '/in/chancechime/',
    'https://www.linkedin.com/in/chancechime',
    'linkedin.com/in/chancechime?trk=people',
    'http://uk.linkedin.com/in/chancechime/',
    'https://www.linkedin.com/in/chancechime/details/experience/',
  ])('%s is the full profile link', (text) => {
    expect(cleanProfileUrl(text)).toBe(full);
  });

  it('keeps other links, without LinkedIn tracking', () => {
    expect(cleanProfileUrl('https://x.example/p?id=1')).toBe('https://x.example/p?id=1');
    expect(cleanProfileUrl('linkedin.com/company/wingtip/?trk=x')).toBe(
      'https://www.linkedin.com/company/wingtip/',
    );
    expect(cleanProfileUrl('  ')).toBe('');
  });

  it.each(['Ana Ruiz', 'in/', '@', 'https://', 'javascript:alert(1)', 'mailto:ana@x.example'])(
    'refuses %s',
    (text) => {
      expect(cleanProfileUrl(text)).toBeNull();
    },
  );
});

describe('contactFromText', () => {
  const types = ['Recruiter ', 'Hiring manager'];
  it.each([
    ['Ana Ruiz', { name: 'Ana Ruiz' }],
    ['anaruiz', { name: 'anaruiz' }],
    [
      'Ana Ruiz, recruiter, ana@wingtip.com',
      { name: 'Ana Ruiz', type: 'Recruiter ', email: 'ana@wingtip.com' },
    ],
    ['Ana Ruiz (hiring manager)', { name: 'Ana Ruiz', type: 'Hiring manager' }],
    ['Ana Ruiz - Head of Data', { name: 'Ana Ruiz', jobTitle: 'Head of Data' }],
    ['Jean-Luc Roy · Data Lead', { name: 'Jean-Luc Roy', jobTitle: 'Data Lead' }],
    ['Ana Ruiz <ana@wingtip.com>', { name: 'Ana Ruiz', email: 'ana@wingtip.com' }],
    [
      'Ana Ruiz https://www.linkedin.com/in/ana-ruiz?trk=x',
      { name: 'Ana Ruiz', linkedin: 'https://www.linkedin.com/in/ana-ruiz' },
    ],
    ['ana@wingtip.com', { email: 'ana@wingtip.com' }],
    ['recruiter', { type: 'Recruiter ' }],
    // A note to yourself isn't a person.
    ['ask HR', {}],
    ['n/a', {}],
    ['  ', {}],
  ])('%s', (text, out) => {
    expect(contactFromText(text, types)).toEqual(out);
  });

  it('a type the database doesn’t have is a job title', () => {
    expect(contactFromText('Ana Ruiz, recruiter')).toEqual({
      name: 'Ana Ruiz',
      jobTitle: 'recruiter',
    });
  });
});

describe('validateContact', () => {
  it('needs a name, and a LinkedIn it can turn into a link', () => {
    expect(validateContact(EMPTY_CONTACT)).toBe('Name is required.');
    expect(validateContact(ada)).toBeNull();
    expect(validateContact({ ...ada, linkedin: 'Ada Park' })).toMatch(/LinkedIn/);
    expect(validateContact({ ...ada, linkedin: 'adapark' })).toBeNull();
  });
});

describe('a tracker linked to a contacts database', () => {
  it('never matches a relation, rollup or formula column', () => {
    const tracker = normalizeSchema({
      id: TRACKER,
      properties: {
        Company: { type: 'title', title: {} },
        Link: { type: 'url', url: {} },
        Contact: { type: 'relation', relation: { data_source_id: 'contacts' } },
        'Outreach status': { type: 'rollup', rollup: { function: 'show_original' } },
        Notes: { type: 'formula', formula: { expression: '' } },
      },
    });
    expect(autoMap(tracker)).toEqual({ company: 'Company', link: 'Link' });
  });
});

describe('finding a contacts database you already have', () => {
  const tracker = normalizeSchema({
    id: 'tracker',
    title: [{ plain_text: 'Jobs' }],
    properties: {
      Company: { type: 'title', title: {} },
      Contacts: { type: 'relation', relation: { data_source_id: 'aaaa-1111' } },
      Interviews: { type: 'relation', relation: { data_source_id: 'bbbb-2222' } },
    },
  });
  const people = { id: 'AAAA1111', title: 'My Contacts' };
  const interviews = { id: 'bbbb2222', title: 'Interviews' };
  const other = { id: 'cccc', title: 'Contacts (old)' };

  it('picks the one linked to the tracker and named like contacts', () => {
    expect(findContactsDb([other, interviews, people], tracker)).toBe(people);
  });

  it('leaves the choice to you when unsure, with linked ones first', () => {
    expect(findContactsDb([other, interviews], tracker)).toBeUndefined();
    expect(findContactsDb([people, { ...interviews, title: 'People' }], tracker)).toBeUndefined();
    expect(findContactsDb([people], null)).toBeUndefined();
    expect(linkedFirst([other, interviews, people], tracker).sorted).toEqual([
      interviews,
      people,
      other,
    ]);
  });
});
