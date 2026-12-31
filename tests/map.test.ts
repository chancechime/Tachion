import { describe, expect, it } from 'vitest';
import {
  EMPTY_FORM,
  formatSalary,
  parseSalary,
  richText,
  toNotionProperties,
  validateForm,
  type FormValues,
} from '@/lib/map';
import { AUTHOR_MAP } from './helpers';

const full: FormValues = {
  company: 'Northwind',
  roles: ['Product Manager', 'Associate, Product'],
  link: 'https://boards.greenhouse.io/northwind/jobs/1',
  website: 'northwind.example',
  dateApplied: '2026-12-16',
  stage: 'Applied ',
  source: 'Direct',
  workType: 'Hybrid ',
  cities: ['San Francisco'],
  salary: '$95,000',
  base: 'PRODUCT',
  tier: '1 Want',
  followUp: '2026-12-23',
  contact: 'Jane (recruiter)',
  notes: 'Health, 401k',
};

describe('toNotionProperties', () => {
  it('uses exact property names, trailing spaces included', () => {
    const props = toNotionProperties(full, AUTHOR_MAP, null);
    expect(Object.keys(props).sort()).toEqual(
      [
        'Company ',
        'Position/Role',
        'Link',
        'Website',
        'Date Applied ',
        'Interview Stage ',
        'Source',
        'Location ',
        'Salary',
        'Base',
        'Tier',
        'Follow-up',
        'Contact',
        'Notes/ Comments/ Benefits',
      ].sort(),
    );
  });

  it('builds each property type in the shape Notion expects', () => {
    const props = toNotionProperties(full, AUTHOR_MAP, null);
    expect(props['Company ']).toEqual({
      title: [{ type: 'text', text: { content: 'Northwind' } }],
    });
    expect(props['Position/Role']).toEqual({
      multi_select: [{ name: 'Product Manager' }, { name: 'Associate Product' }],
    });
    expect(props['Link']).toEqual({ url: full.link });
    expect(props['Website']).toEqual({
      rich_text: [{ type: 'text', text: { content: 'northwind.example' } }],
    });
    expect(props['Date Applied ']).toEqual({ date: { start: '2026-12-16' } });
    expect(props['Interview Stage ']).toEqual({ status: { name: 'Applied ' } });
    expect(props['Source']).toEqual({ select: { name: 'Direct' } });
    expect(props['Location ']).toEqual({
      multi_select: [{ name: 'Hybrid ' }, { name: 'San Francisco' }],
    });
    expect(props['Salary']).toEqual({ number: 95000 });
    expect(props['Tier']).toEqual({ select: { name: '1 Want' } });
    expect(props['Follow-up']).toEqual({ date: { start: '2026-12-23' } });
  });

  it('omits empty fields but always sends the title', () => {
    const props = toNotionProperties(
      {
        ...EMPTY_FORM,
        company: 'Acme',
        link: 'https://acme.example/j',
      },
      AUTHOR_MAP,
      null,
    );
    expect(Object.keys(props).sort()).toEqual(['Company ', 'Link']);
  });

  it('dedupes multi-select values', () => {
    const props = toNotionProperties(
      { ...full, roles: ['PM', 'PM'], workType: '', cities: [] },
      AUTHOR_MAP,
      null,
    );
    expect(props['Position/Role']).toEqual({ multi_select: [{ name: 'PM' }] });
    expect(props['Location ']).toBeUndefined();
  });
});

describe('richText', () => {
  it('splits text into 2000-character chunks', () => {
    const chunks = richText('a'.repeat(4500));
    expect(chunks.map((c) => c.text.content.length)).toEqual([2000, 2000, 500]);
  });
  it('returns an empty array for empty text', () => {
    expect(richText('')).toEqual([]);
  });
});

describe('parseSalary', () => {
  it.each([
    ['$85,000', 85000],
    ['85k', 85000],
    ['95000 - 120000', 95000],
    ['72000.5', 72000.5],
    ['', null],
    ['competitive', null],
  ])('%s -> %s', (input, expected) => {
    expect(parseSalary(input)).toBe(expected);
  });
});

describe('formatSalary', () => {
  it.each([
    ['95000', '$95,000'],
    ['85k', '$85,000'],
    ['72000.5', '$72,000.50'],
    ['$95,000.00', '$95,000'],
    ['95000.5', '$95,000.50'],
    ['23.13', '$23.13'],
    ['', ''],
    ['competitive', 'competitive'],
  ])('%s -> %s', (input, expected) => {
    expect(formatSalary(input)).toBe(expected);
  });

  it('round-trips through parseSalary', () => {
    expect(parseSalary(formatSalary('118250.75'))).toBe(118250.75);
  });
});

describe('validateForm', () => {
  it('requires company and link', () => {
    expect(validateForm(EMPTY_FORM)).toMatch(/Company/);
    expect(validateForm({ ...EMPTY_FORM, company: 'A' })).toMatch(/Link/);
    expect(validateForm(full)).toBeNull();
  });
});
