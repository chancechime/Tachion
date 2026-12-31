import { describe, expect, it } from 'vitest';
import { normalizeSchema } from '@/lib/notion';
import {
  daysFrom,
  payBar,
  payRange,
  rangeText,
  relativeDay,
  shortMoney,
  stageTrack,
  tierBars,
  writePay,
} from '@/lib/visuals';

describe('payRange', () => {
  it.each([
    ['$95k-$120k', 95000, 120000],
    ['$95,000–$120,000/year', 95000, 120000],
    ['$120,000 to $95,000', 95000, 120000],
    ['$95,000', 95000, 95000],
    ['$95-120k', 95000, 120000],
    ['$120,000 - $140,000 per year', 120000, 140000],
    ['between $95,000 and $120,000', 95000, 120000],
    ['95k to 120k USD', 95000, 120000],
    ['$95,000/year - $120,000/year', 95000, 120000],
    ['$95,000 and a $5,000 bonus', 95000, 95000],
    ['$95k, 401(k), 15 days off', 95000, 95000],
  ])('%s', (text, min, max) => {
    expect(payRange(text)).toEqual({ min, max });
  });

  it.each([
    '$24–$28/hour',
    '$24–$28',
    '$4,000/month',
    '$4,000 monthly',
    '$1,200 a week',
    '€60,000',
    'CAD 80,000',
    'C$80,000',
    '80,000 GBP',
    'competitive',
    'Posted in 2026',
    '',
  ])('no yearly dollars in "%s"', (text) => {
    expect(payRange(text)).toBeNull();
  });
});

describe('writePay', () => {
  const to = { min: 100000, max: 130000 };
  it.each([
    ['$95k-$120k', '$100,000-$130,000'],
    ['$95,000–$120,000/year, plus bonus', '$100,000–$130,000/year, plus bonus'],
    ['$95,000/year - $120,000/year', '$100,000/year - $130,000/year'],
    ['between $95,000 and $120,000', 'between $100,000 and $130,000'],
    ['$95-120k', '$100,000-$130,000'],
    ['95k to 120k USD', '$100,000 to $130,000 USD'],
    ['$95,000/year', '$100,000–$130,000/year'],
    ['$95,000 and a $5,000 bonus', '$100,000–$130,000 and a $5,000 bonus'],
    ['$24–$28/hour', '$24–$28/hour'],
  ])('%s', (text, out) => {
    expect(writePay(text, to)).toBe(out);
    if (out.includes('100,000')) expect(payRange(out)).toEqual(to);
  });

  it('writes one amount when both are the same', () => {
    const one = { min: 100000, max: 100000 };
    expect(writePay('$95k–$120k/year', one)).toBe('$100,000/year');
    expect(writePay('between $95,000 and $120,000 a year', one)).toBe('$100,000 a year');
  });
});

describe('payBar', () => {
  it('runs between round amounts just outside the range, so a narrow range is still a bar', () => {
    expect(payBar({ min: 72000, max: 73000 })).toEqual({
      start: 70000,
      end: 75000,
      left: 40,
      width: 20,
    });
    expect(payBar({ min: 95000, max: 120000 })).toEqual({
      start: 75000,
      end: 125000,
      left: 40,
      width: 50,
    });
    // A range that ends on a round amount still has room on both sides.
    expect(payBar({ min: 70000, max: 75000 })).toMatchObject({ start: 65000, end: 80000 });
    expect(payBar({ min: 100000, max: 300000 })).toMatchObject({ start: 0, end: 500000 });
    expect(payBar({ min: 95000, max: 95000 })).toEqual({
      start: 90000,
      end: 100000,
      left: 50,
      width: 0,
    });
  });

  it('never draws a range as a sliver', () => {
    for (let min = 20_000; min < 400_000; min += 7_300)
      for (const span of [500, 1_000, 5_000, 12_000, 40_000, 130_000]) {
        const { start, end, left, width } = payBar({ min, max: min + span });
        expect(start).toBeGreaterThanOrEqual(0);
        expect(left + width).toBeLessThan(100);
        // Under $1,000 apart is the only narrow case.
        expect(width, `${min} + ${span} on ${start} to ${end}`).toBeGreaterThanOrEqual(
          span < 1000 ? 5 : 10,
        );
      }
  });

  it('marks your amount, and grows to fit it', () => {
    const range = { min: 95000, max: 120000 };
    expect(payBar(range, 105000)).toEqual({ ...payBar(range), mark: 60 });
    expect(payBar(range, 180000)).toMatchObject({ start: 75000, end: 200000, mark: 84 });
    expect(payBar(range, 60000)).toMatchObject({ start: 50000, end: 125000 });
    // Half typed ("10500" on the way to 105000), hourly or absurd amounts don't move anything.
    for (const other of [null, 9, 45, 10500, 10_000_001])
      expect(payBar(range, other)).toEqual(payBar(range));
  });
});

describe('money text', () => {
  it('is short and keeps halves', () => {
    expect(rangeText({ min: 95000, max: 120000 })).toBe('$95k to $120k');
    expect(rangeText({ min: 95000, max: 95000 })).toBe('$95k');
    expect(shortMoney(72500)).toBe('$72.5k');
    expect(shortMoney(800)).toBe('$800');
    expect(shortMoney(1200000)).toBe('$1.2M');
    expect(shortMoney(999990)).toBe('$1M');
  });
});

describe('days', () => {
  it('counts calendar days', () => {
    expect(daysFrom('2027-01-07', '2026-12-31')).toBe(7);
    expect(daysFrom('2027-03-20', '2027-03-10')).toBe(10);
    expect(daysFrom('2026-12-28', '2026-12-31')).toBe(-3);
    for (const bad of ['', '2026-1', '0002-01-07', '2026-02-31'])
      expect(daysFrom(bad, '2026-12-31')).toBeNull();
  });

  it.each([
    [0, 'Today'],
    [1, 'Tomorrow'],
    [7, 'In 7 days'],
    [-1, 'Yesterday'],
    [-3, '3 days ago'],
  ])('%i', (days, text) => expect(relativeDay(days)).toBe(text));
});

describe('stageTrack', () => {
  const four = ['Not Applied ', 'Applied ', 'Offer ', 'Rejected '];
  const steps = [
    { label: 'Not Applied', value: 'Not Applied ' },
    { label: 'Applied', value: 'Applied ' },
    { label: 'Offer', value: 'Offer ' },
  ];
  const eight = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'Rejected'];
  const groups = [
    { name: 'To-do', options: ['A', 'B'] },
    { name: 'In progress', options: ['C', 'D', 'E'] },
    { name: 'Complete', options: ['F', 'G', 'Rejected'] },
  ];

  it('has a step per stage, without Rejected', () => {
    expect(stageTrack('Applied ', four)).toEqual({ kind: 'steps', steps, at: 1, ended: false });
    expect(stageTrack('Rejected ', four)).toEqual({ kind: 'steps', steps, at: -1, ended: true });
    expect(stageTrack('', four)).toMatchObject({ at: -1, ended: false });
    expect(stageTrack('Brand new', four)).toMatchObject({ at: -1, ended: false });
  });

  it('shows five stages as steps when Rejected is the sixth option', () => {
    expect(stageTrack('A', ['A', 'B', 'C', 'D', 'E', 'Rejected']).steps).toHaveLength(5);
  });

  it('shows the status groups when there are more than five stages', () => {
    expect(stageTrack('D', eight, groups)).toEqual({
      kind: 'groups',
      steps: [{ label: 'To-do' }, { label: 'In progress' }, { label: 'Complete' }],
      at: 1,
      ended: false,
    });
    expect(stageTrack('Rejected', eight, groups)).toMatchObject({ at: -1, ended: true });
  });

  it('has no track for many stages without groups, or no stages', () => {
    expect(stageTrack('D', eight).kind).toBe('none');
    expect(stageTrack('', []).kind).toBe('none');
  });
});

describe('tierBars', () => {
  it('fills more bars for a higher tier', () => {
    expect([tierBars(0, 3), tierBars(2, 3), tierBars(4, 5), tierBars(-1, 3)]).toEqual([3, 1, 1, 0]);
  });
});

describe('normalizeSchema', () => {
  const read = (config: object, type = 'status') =>
    normalizeSchema({ id: 'x', properties: { Stage: { type, [type]: config } } }).properties.Stage;

  it('keeps option colors and status groups', () => {
    expect(
      read({
        options: [
          { id: '1', name: 'Applied ', color: 'blue' },
          { id: '2', name: 'Offer ', color: 'green' },
        ],
        groups: [
          { name: 'To-do', option_ids: ['1', 'gone'] },
          { name: 'Complete', option_ids: ['2'] },
        ],
      }),
    ).toEqual({
      type: 'status',
      options: ['Applied ', 'Offer '],
      colors: { 'Applied ': 'blue', 'Offer ': 'green' },
      groups: [
        { name: 'To-do', options: ['Applied '] },
        { name: 'Complete', options: ['Offer '] },
      ],
    });
  });

  it('leaves both out when Notion sends none', () => {
    expect(read({ options: [{ name: 'Applied' }] }, 'select')).toEqual({
      type: 'select',
      options: ['Applied'],
    });
  });
});
