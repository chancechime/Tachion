import { describe, expect, it } from 'vitest';
import {
  bumpTally,
  celebrates,
  cheer,
  countToday,
  normalizeTally,
  todayTitle,
  totalLine,
  unbumpTally,
} from '@/lib/counter';

const EMPTY = { date: '', count: 0, total: 0 };

describe('normalizeTally', () => {
  it('treats missing or malformed values as empty', () => {
    expect(normalizeTally(undefined)).toEqual(EMPTY);
    expect(normalizeTally('x')).toEqual(EMPTY);
    expect(normalizeTally({})).toEqual(EMPTY);
    expect(normalizeTally({ date: 5, count: 'a', total: -1 })).toEqual(EMPTY);
  });

  it('keeps a valid tally', () => {
    const t = { date: '2026-12-22', count: 2, total: 9 };
    expect(normalizeTally(t)).toEqual(t);
  });
});

describe('bumpTally', () => {
  it('starts over on a new day and keeps the total growing', () => {
    expect(bumpTally({ date: '2026-12-21', count: 5, total: 9 }, '2026-12-22')).toEqual({
      date: '2026-12-22',
      count: 1,
      total: 10,
    });
  });

  it('adds one on the same day', () => {
    expect(bumpTally({ date: '2026-12-22', count: 2, total: 9 }, '2026-12-22')).toEqual({
      date: '2026-12-22',
      count: 3,
      total: 10,
    });
  });
});

describe('unbumpTally', () => {
  it('takes back a save from today, or from an earlier day', () => {
    const t = { date: '2026-12-22', count: 2, total: 9 };
    expect(unbumpTally(t, '2026-12-22')).toEqual({ date: '2026-12-22', count: 1, total: 8 });
    expect(unbumpTally(t, '2026-12-21')).toEqual({ date: '2026-12-22', count: 2, total: 8 });
  });

  it('never goes below zero', () => {
    expect(unbumpTally(EMPTY, '2026-12-22')).toEqual(EMPTY);
  });
});

describe('countToday', () => {
  it('is 0 when the tally is from another day', () => {
    expect(countToday({ date: '2026-12-21', count: 5, total: 9 }, '2026-12-22')).toBe(0);
  });

  it('is the stored count on the same day', () => {
    expect(countToday({ date: '2026-12-22', count: 5, total: 9 }, '2026-12-22')).toBe(5);
  });
});

describe('cheer', () => {
  it('is empty at zero', () => {
    expect(cheer(0)).toBe('');
  });

  it('marks the first one of the day', () => {
    expect(cheer(1)).toContain('First one today');
  });

  it.each([3, 5, 10, 25])('mentions the count (%i)', (n) => {
    expect(cheer(n)).not.toBe('');
    expect(cheer(n)).toContain(String(n));
  });
});

describe('totalLine', () => {
  it.each([
    [0, ''],
    [1, '1 application in all'],
    [42, '42 applications in all'],
  ])('%i', (n, text) => {
    expect(totalLine(n)).toBe(text);
  });
});

describe('todayTitle', () => {
  it.each([
    [0, 9, ''],
    [1, 1, '1 application logged today, 1 in all'],
    [3, 42, '3 applications logged today, 42 in all'],
  ])('%i today, %i in all', (today, total, text) => {
    expect(todayTitle(today, total)).toBe(text);
  });
});

describe('celebrates', () => {
  it('marks the first, fifth and tenth save of the day', () => {
    expect([0, 1, 2, 5, 9, 10, 11].filter(celebrates)).toEqual([1, 5, 10]);
  });
});
