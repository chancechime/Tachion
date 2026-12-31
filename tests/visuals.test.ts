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

describe('payBar', () => {
  it('runs from $0 to the next $50,000 above the range, at least $150,000', () => {
    expect(payBar({ min: 95000, max: 120000 })).toEqual({ left: 63.3, width: 16.7, end: 150000 });
    expect(payBar({ min: 140000, max: 160000 }).end).toBe(200000);
    expect(payBar({ min: 140000, max: 200000 }).end).toBe(250000);
    expect(payBar({ min: 95000, max: 95000 })).toEqual({ left: 63.3, width: 0, end: 150000 });
  });

  it('marks your amount, and grows to fit it', () => {
    const range = { min: 95000, max: 120000 };
    expect(payBar(range, 105000)).toEqual({ left: 63.3, width: 16.7, end: 150000, mark: 70 });
    expect(payBar(range, 180000)).toMatchObject({ end: 200000, mark: 90 });
    // Half typed, hourly or absurd amounts don't move anything.
    for (const other of [null, 9, 45, 10_000_001])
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
