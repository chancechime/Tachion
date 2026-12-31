import { describe, expect, it } from 'vitest';
import { autoMap } from '@/lib/fields';
import {
  caseProblems,
  FIELDS,
  mixReport,
  selectCases,
  UNCHECKED,
  type Case,
  type LocalCase,
} from './eval/cases';
import { evalSchema, formValues, shownAnswer } from './eval/reader';
import { judge, report, reportAll, selectionText, summarize, timing } from './eval/score';
import { AUTHOR_MAP } from './helpers';

const answers = {
  company: 'Acme',
  role: 'Data Analyst',
  city: null,
  workType: 'Remote',
  salary: 90000,
  base: 'DATA',
};
const local = (over: Partial<LocalCase> = {}): LocalCase => ({
  confirmed: true,
  capture: 'a.json',
  url: 'https://jobs.lever.co/acme/1',
  site: 'Ashby or Lever',
  set: 'tune',
  traits: [],
  expected: answers,
  causes: {},
  ...over,
});
const synthetic = [{ page: 's.html', url: 'https://x.example/', expected: answers }];
const scored = (over: Partial<Case> = {}): Case => ({
  page: 'a.json',
  url: 'https://x.example/',
  set: 'tune',
  expected: answers,
  ...over,
});

describe('judge', () => {
  it.each([
    ['company', 'acme ', 'Acme', 'right'],
    ['company', 'Acme Inc.', 'Acme', 'wrong'],
    ['company', '', 'Acme', 'blank'],
    ['role', undefined, 'Data Analyst', 'blank'],
    ['workType', 'On-site ', 'On-site', 'right'],
    ['salary', 90000, 90000, 'right'],
    ['salary', 95000, 90000, 'wrong'],
    ['salary', undefined, 90000, 'blank'],
    ['city', 'Redmond WA', 'Redmond', 'right'],
    ['city', 'Seattle', 'Redmond', 'wrong'],
  ] as const)('%s: given %j, expected %j is %s', (field, given, want, verdict) => {
    expect(judge(field, given, want)).toBe(verdict);
  });

  it('null means not on the page: blank is right, anything else is wrong', () => {
    expect(judge('salary', undefined, null)).toBe('right');
    expect(judge('city', '', null)).toBe('right');
    expect(judge('city', 'Austin', null)).toBe('wrong');
  });
});

describe('summarize and report', () => {
  const results = [
    {
      case: scored({ causes: { salary: 'pay is in an image' } }),
      answer: { ...answers, city: 'Austin', salary: undefined },
      ms: 4,
    },
    { case: scored({ page: 'b.json', set: 'held' }), answer: { ...answers, city: '' }, ms: 10 },
  ];

  it('counts right, blank and wrong per field and overall', () => {
    const s = summarize(results);
    expect(s.fields.city).toEqual({ right: 1, blank: 0, wrong: 1, total: 2, rightlyEmpty: 1 });
    expect(s.fields.salary).toMatchObject({ right: 1, blank: 1, wrong: 0, total: 2 });
    expect(s.overall).toEqual({ right: 10, blank: 1, wrong: 1, total: 12, rightlyEmpty: 1 });
  });

  it('lists each miss with expected, given and the likely cause or a slot for it', () => {
    const text = report('Tune half', results.slice(0, 1));
    expect(text).toContain(
      'a.json (Acme) | city | wrong | expected (blank) | given "Austin" | likely cause: ________',
    );
    expect(text).toContain(
      'a.json (Acme) | salary | blank | expected 90000 | given (blank) | likely cause: pay is in an image',
    );
  });

  it('reports the halves apart, then together', () => {
    const text = reportAll(results);
    expect(text).toMatch(/Tune half: 1 page\n[\s\S]*Held half: 1 page\n[\s\S]*Both halves\n/);
  });

  it('gives the median and slowest time', () => {
    expect(timing(results)).toBe('median 7.0 ms, slowest 10.0 ms (b.json)');
  });
});

describe('selectCases', () => {
  it('uses the synthetic pages only when there are no real cases', () => {
    expect(selectCases(synthetic, [], { held: false })).toMatchObject({
      synthetic: true,
      cases: [{ page: 's.html', set: 'tune' }],
    });
    expect(selectCases(synthetic, [local({ confirmed: false })], { held: false })).toEqual({
      synthetic: false,
      cases: [],
      heldSkipped: 0,
      unconfirmed: 1,
    });
  });

  it('leaves held cases out unless asked, and says how many', () => {
    const cases = [
      local(),
      local({ capture: 'b.json', set: 'held' }),
      local({ capture: 'c.json', set: 'held', confirmed: false }),
    ];
    const normal = selectCases(synthetic, cases, { held: false });
    expect(normal.cases.map((c) => c.page)).toEqual(['a.json']);
    expect(selectionText(normal)).toContain('Skipped: 1 held case (EVAL_HELD=1 scores them)');
    expect(selectionText(normal)).toContain('1 unconfirmed case.');
    const all = selectCases(synthetic, cases, { held: true });
    expect(all.cases.map((c) => c.page)).toEqual(['a.json', 'b.json']);
    expect(all).toMatchObject({ heldSkipped: 0, unconfirmed: 1 });
  });

  it('refuses a confirmed case with unfinished answers', () => {
    const c = local({ expected: { ...answers, city: UNCHECKED } });
    expect(() => selectCases(synthetic, [c], { held: false })).toThrow(/a\.json: city: still "\?"/);
    expect(caseProblems({ ...c, confirmed: false })).toEqual([]);
  });

  it('refuses unusable entries', () => {
    expect(caseProblems(local({ expected: { company: 'Acme' } }))).toHaveLength(5);
    expect(caseProblems(local({ confirmed: 'yes' as unknown as boolean }))).toHaveLength(1);
    expect(caseProblems(local({ capture: '../../.env.json' }))).toHaveLength(1);
    expect(caseProblems(local({ set: 'hold' as 'held' }))).toHaveLength(1);
    expect(
      caseProblems(
        local({ expected: { ...answers, salary: '$90k', workType: 'WFH', base: null } }),
      ),
    ).toHaveLength(3);
    expect(() => selectCases(synthetic, [local(), local()], { held: false })).toThrow(
      /listed twice/,
    );
  });
});

describe('the form as scored', () => {
  const options = { roles: ['Data Analyst'], cities: ['Redmond WA'] };

  it('matches the author’s tracker columns', () => {
    expect(autoMap(evalSchema(options))).toEqual(AUTHOR_MAP);
  });

  it('goes through the real prefill: options reused, last Base as the fallback', () => {
    const job = {
      company: 'Acme',
      role: 'data analyst',
      city: 'Redmond',
      workType: 'Remote' as const,
      salary: 90000,
      via: [],
    };
    const a = shownAnswer(formValues(job, 'https://x.example/', options, 'GENERAL'));
    expect(a).toEqual({
      company: 'Acme',
      role: 'Data Analyst',
      city: 'Redmond WA',
      workType: 'Remote ',
      salary: 90000,
      base: 'DATA',
    });
    const baker = { role: 'Baker', via: [] };
    expect(shownAnswer(formValues(baker, 'https://x.example/', options, 'GENERAL')).base).toBe(
      'GENERAL',
    );
    expect(shownAnswer(formValues(baker, 'https://x.example/', options)).base).toBe('');
  });
});

it('mixReport shows what is still missing', () => {
  const text = mixReport([local({ traits: ['remote'] })]);
  expect(text).toContain('1 of 20 postings, 1 confirmed (1 tune, 0 held)');
  expect(text).toContain('need 3  Ashby or Lever: 1/4');
  expect(text).toContain('need 2  remote (at least): 1/3');
  expect(FIELDS).toHaveLength(6);
});
