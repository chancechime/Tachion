import { describe, expect, it } from 'vitest';
import { addDays } from '@/lib/dates';
import { buildInitialValues, reconcile } from '@/lib/prefill';
import type { NormalizedSchema } from '@/lib/schema';
import { AUTHOR_MAP } from './helpers';

const schema: NormalizedSchema = {
  dataSourceId: 'ds',
  title: 'Tracker',
  fetchedAt: 0,
  properties: {
    'Position/Role': { type: 'multi_select', options: ['Product Manager', 'Software Engineer I'] },
    'Location ': {
      type: 'multi_select',
      options: ['Hybrid ', 'Remote ', 'On-site ', 'Austin', 'San Francisco'],
    },
    'Interview Stage ': { type: 'status', options: ['Not Applied ', 'Applied ', 'Offer '] },
    Source: {
      type: 'select',
      options: ['Feed', 'LinkedIn', 'Indeed', 'Handshake', 'Direct', 'Agency'],
    },
    Tier: { type: 'select', options: ['1 Want', '2 Reachable', '3 Stretch'] },
    Base: { type: 'select', options: ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL'] },
  },
};

const settings = {
  followUpDays: 7,
  defaultTier: '2 Reachable',
  defaultBase: 'GENERAL',
  defaultStage: 'Applied ',
};

describe('buildInitialValues', () => {
  it('fills defaults and snaps extracted values to existing options', () => {
    const v = buildInitialValues({
      url: 'https://www.linkedin.com/jobs/search/?currentJobId=99&utm_source=x',
      job: {
        company: 'Acme',
        role: 'product manager',
        city: 'austin',
        workType: 'Remote',
        salary: 90000,
        via: ['jsonld'],
      },
      settings,
      schema,
      map: AUTHOR_MAP,
      lastBase: 'PRODUCT',
      today: '2026-12-30',
    });
    expect(v).toMatchObject({
      company: 'Acme',
      roles: ['Product Manager'],
      cities: ['Austin'],
      workType: 'Remote ',
      link: 'https://www.linkedin.com/jobs/view/99/',
      source: 'LinkedIn',
      website: '',
      dateApplied: '2026-12-30',
      followUp: '2027-01-06',
      stage: 'Applied ',
      tier: '2 Reachable',
      base: 'PRODUCT',
      salary: '$90,000.00',
    });
  });

  it('keeps unknown roles as new options and uses default base without history', () => {
    const v = buildInitialValues({
      url: 'https://careers.acme.example/1',
      job: { role: 'Robot Wrangler', via: ['title'] },
      settings,
      schema,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-16',
    });
    expect(v.roles).toEqual(['Robot Wrangler']);
    expect(v.base).toBe('GENERAL');
    expect(v.source).toBe('Direct');
    expect(v.website).toBe('acme.example');
  });

  it('works without a schema or extraction', () => {
    const v = buildInitialValues({
      url: '',
      job: null,
      settings,
      schema: null,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-16',
    });
    expect(v.stage).toBe('Applied ');
    expect(v.roles).toEqual([]);
  });

  it('picks Base from the job title, else the last one used', () => {
    const base = (role: string | undefined) =>
      buildInitialValues({
        url: 'https://example.com/jobs/1',
        job: role ? { role, via: ['jsonld'] } : null,
        settings,
        schema,
        map: AUTHOR_MAP,
        lastBase: 'PRODUCT',
        today: '2026-12-30',
      }).base;
    expect(base('Help Desk Technician')).toBe('SUPPORT');
    expect(base('Senior Data Analyst')).toBe('DATA');
    expect(base('Software Engineer')).toBe('PRODUCT');
    expect(base(undefined)).toBe('PRODUCT');
  });

  it('sets Source to Agency for agency posts on their own site, not on job boards', () => {
    const source = (url: string) =>
      buildInitialValues({
        url,
        job: { company: 'Contoso Health', agency: 'Talent Bridge', via: ['body'] },
        settings,
        schema,
        map: AUTHOR_MAP,
        lastBase: '',
        today: '2026-12-30',
      }).source;
    expect(source('https://talentbridge.example/jobs/9')).toBe('Agency');
    expect(source('https://www.linkedin.com/jobs/view/1')).toBe('LinkedIn');
  });

  it('resolves the city from location hints against your options', () => {
    const city = (hints: string[], c?: string) =>
      buildInitialValues({
        url: 'https://example.com/jobs/1',
        job: { city: c, locationHints: hints, via: ['body'] },
        settings,
        schema,
        map: AUTHOR_MAP,
        lastBase: '',
        today: '2026-12-30',
      }).cities;
    expect(city(['Austin, TX'], 'Austin')).toEqual(['Austin']);
    expect(city(['San Francisco, California'])).toEqual(['San Francisco']);
    expect(city(['Remote (United States)'])).toEqual([]);
  });

  it('puts the page notes in Notes', () => {
    const v = buildInitialValues({
      url: 'https://example.com/jobs/1',
      job: { notes: 'Pay: $24–$28/hour', via: ['text'] },
      settings,
      schema,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-30',
    });
    expect(v.notes).toBe('Pay: $24–$28/hour');
    expect(v.base).toBe('GENERAL');
  });
});

describe('reconcile', () => {
  it('drops select values Notion does not have, keeps new multi-select values', () => {
    const v = reconcile(
      {
        ...buildInitialValues({
          url: '',
          job: null,
          settings,
          schema: null,
          map: AUTHOR_MAP,
          lastBase: '',
          today: '2026-12-16',
        }),
        tier: 'Dream',
        workType: 'remote',
        cities: ['Nowhere'],
      },
      schema,
      AUTHOR_MAP,
    );
    expect(v.tier).toBe('');
    expect(v.workType).toBe('Remote ');
    expect(v.cities).toEqual(['Nowhere']);
  });

  it('keeps a new value for a select column, drops one for a status column', () => {
    const base = buildInitialValues({
      url: '',
      job: null,
      settings,
      schema: null,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-16',
    });
    const v = reconcile(
      { ...base, source: 'Referral', base: 'OPS', stage: 'Dream stage' },
      schema,
      AUTHOR_MAP,
    );
    // Source and Base are selects: Notion adds the option on save.
    expect(v.source).toBe('Referral');
    expect(v.base).toBe('OPS');
    // Interview Stage is a status: the API can't add options.
    expect(v.stage).toBe('');
    // An existing option still snaps to its exact name.
    expect(reconcile({ ...base, source: 'linkedin' }, schema, AUTHOR_MAP).source).toBe('LinkedIn');
  });

  it('keeps only the first role (older drafts may hold several)', () => {
    const base = buildInitialValues({
      url: '',
      job: null,
      settings,
      schema: null,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-16',
    });
    expect(
      reconcile({ ...base, roles: ['Data Analyst', 'Other'] }, schema, AUTHOR_MAP).roles,
    ).toEqual(['Data Analyst']);
    expect(reconcile({ ...base, roles: ['A', 'B'] }, null, AUTHOR_MAP).roles).toEqual(['A']);
  });
});

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-02-27', 2)).toBe('2028-02-29');
  });

  it('uses the company page around an embedded posting for Website', () => {
    const v = buildInitialValues({
      url: 'https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e?embed=js',
      pageUrl: 'https://www.finvari.com/careers?ashby_jid=e750f0c5',
      job: { role: 'Analyst', via: ['title'] },
      settings,
      schema,
      map: AUTHOR_MAP,
      lastBase: '',
      today: '2026-12-16',
    });
    expect(v.link).toBe('https://jobs.ashbyhq.com/finvari/e750f0c5-d4c3-4907-b134-772de07aad6e');
    expect(v.website).toBe('finvari.com');
    expect(v.source).toBe('Direct');
  });
});
