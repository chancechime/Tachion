import { describe, expect, it } from 'vitest';
import { DEFAULT_ORDER } from '@/lib/fields';
import { closestOptions, type NormalizedSchema } from '@/lib/schema';
import { EMPTY_FORM } from '@/lib/map';
import {
  addText,
  editPay,
  fieldLabel,
  choiceStyle,
  editFirstLine,
  freeColumns,
  fullRowFields,
  loneHalves,
  dragTarget,
  moveShown,
  noteChips,
  notesLines,
  payFacts,
  sizeFromDrag,
  sizeOf,
  sizesFor,
  tileExtras,
} from '@/lib/tiles';

const prop = (type: string, options: string[] = []) => ({ type, options });

describe('tile sizes', () => {
  it('defaults copy the form as it was before tiles', () => {
    for (const key of ['role', 'workType', 'city', 'tier'] as const)
      expect(sizeOf(key)).toBe('full');
    expect(sizeOf('notes')).toBe('tall');
    for (const key of ['salary', 'stage', 'source', 'base', 'followUp', 'website'] as const)
      expect(sizeOf(key)).toBe('half');
  });

  it('ignores sizes that are unknown or not offered for the field', () => {
    expect(sizeOf('salary', { salary: 'tall' })).toBe('tall');
    expect(sizeOf('salary', { salary: 'huge' as never })).toBe('half');
    expect(sizeOf('website', { website: 'tall' })).toBe('half');
  });

  it('offers Tall only where there is more to show', () => {
    expect(sizesFor('website')).toEqual(['half', 'full']);
    expect(sizesFor('contact')).toEqual(['half', 'full']);
    expect(sizesFor('salary')).toEqual(['half', 'full', 'tall']);
  });
});

describe('fullRowFields', () => {
  it('pairs half-width fields; one left alone takes the whole row', () => {
    // Default order: Source+Stage, Base+Salary, Date applied+Follow-up, Website+Contact.
    expect([...fullRowFields(DEFAULT_ORDER)].sort()).toEqual(
      ['city', 'notes', 'role', 'tier', 'workType'].sort(),
    );
    // Base ticked off: Salary has no partner before Tier, so it stretches.
    const noBase = DEFAULT_ORDER.filter((k) => k !== 'base');
    expect(fullRowFields(noBase).has('salary')).toBe(true);
    expect(fullRowFields(noBase).has('stage')).toBe(false);
    // Contact ticked off: Website is last on its row.
    expect(fullRowFields(DEFAULT_ORDER.filter((k) => k !== 'contact')).has('website')).toBe(true);
  });

  it('re-pairs after a removal shifts the pairs', () => {
    // Stage gone: Source pairs with Base, Salary is left before Tier and stretches.
    const order = DEFAULT_ORDER.filter((k) => k !== 'stage');
    const full = fullRowFields(order);
    expect(full.has('source')).toBe(false);
    expect(full.has('base')).toBe(false);
    expect(full.has('salary')).toBe(true);
  });

  it('follows the stored sizes and tells a lone Half from a Full row', () => {
    const sizes = { salary: 'full' } as const;
    expect([...fullRowFields(['salary', 'stage'], sizes)]).toEqual(['salary', 'stage']);
    expect([...loneHalves(['salary', 'stage'], sizes)]).toEqual(['stage']);
    expect(loneHalves(['salary', 'stage']).size).toBe(0);
  });
});

describe('moveShown', () => {
  const order = ['role', 'base', 'salary', 'tier'] as const;
  const shown = ['role', 'salary', 'tier'] as const;

  it('lands where it was dropped; hidden fields keep their place', () => {
    expect(moveShown([...order], [...shown], 'tier', 0)).toEqual([
      'tier',
      'role',
      'base',
      'salary',
    ]);
    expect(moveShown([...order], [...shown], 'role', 1)).toEqual([
      'base',
      'salary',
      'role',
      'tier',
    ]);
    expect(moveShown([...order], [...shown], 'role', 2)).toEqual([
      'base',
      'salary',
      'tier',
      'role',
    ]);
  });

  it('changes nothing for the same place, past the ends, or a field not shown', () => {
    expect(moveShown([...order], [...shown], 'role', 0)).toEqual(order);
    expect(moveShown([...order], [...shown], 'role', -1)).toEqual(order);
    expect(moveShown([...order], [...shown], 'tier', 3)).toEqual(order);
    expect(moveShown([...order], [...shown], 'base', 0)).toEqual(order);
  });
});

describe('freeColumns', () => {
  const schema: NormalizedSchema = {
    dataSourceId: 'd',
    title: '',
    fetchedAt: 0,
    properties: {
      Source: prop('select'),
      Base: prop('select'),
      Tier: prop('select'),
      'Location ': prop('multi_select', ['Remote ', 'Austin']),
      'Position/Role': prop('multi_select'),
      Salary: prop('number'),
    },
  };
  const map = {
    source: 'Source',
    base: 'Base',
    tier: 'Tier',
    role: 'Position/Role',
    workType: 'Location ',
    city: 'Location ',
  };

  it('leaves out columns another field uses, and other types', () => {
    expect(freeColumns('source', map, schema)).toEqual(['Source']);
    const { base: _gone, ...noBase } = map;
    expect(freeColumns('source', noBase, schema)).toEqual(['Source', 'Base']);
    expect(freeColumns('source', map, null)).toEqual([]);
  });

  it('lets only work type and city share a column, spelled exactly', () => {
    expect(freeColumns('workType', map, schema)).toContain('Location ');
    expect(freeColumns('city', map, schema)).toContain('Location ');
    expect(freeColumns('role', map, schema)).toEqual(['Position/Role']);
  });
});

describe('notes', () => {
  it('reads the Pay, Benefits and Schedule lines', () => {
    expect(notesLines('Pay: $95k–$120k\nSchedule: Full-time')).toEqual({
      pay: '$95k–$120k',
      schedule: 'Full-time',
    });
    expect(notesLines('Great team\nbenefits:  medical, 401(k) ')).toEqual({
      benefits: 'medical, 401(k)',
    });
    expect(notesLines('Pay:\nI will pay: later')).toEqual({});
    expect(notesLines('')).toEqual({});
  });

  it('splits the facts from the rest of the notes', () => {
    expect(noteChips('Pay: $95k\nBenefits: medical, 401(k)\nGood team')).toEqual({
      chips: ['$95k', 'medical, 401(k)'],
      rest: 'Good team',
    });
    // Only the first line of each kind becomes a chip; nothing is dropped.
    expect(noteChips('One\nPay: $95k\nPay: or more')).toEqual({
      chips: ['$95k'],
      rest: 'One\nPay: or more',
    });
    expect(noteChips('')).toEqual({ chips: [], rest: '' });
  });

  it('edits the first line and keeps the others', () => {
    expect(editFirstLine('a\nb\nc', 'x')).toBe('x\nb\nc');
    expect(editFirstLine('', 'x')).toBe('x');
  });
});

describe('choiceStyle', () => {
  it('follows the size table', () => {
    expect(choiceStyle('stage', 'half', 3)).toBe('dropdown');
    // At Full row Stage is a track; the dropdown is for stages a track can't show.
    expect(choiceStyle('stage', 'full', 3)).toBe('dropdown');
    expect(choiceStyle('tier', 'full', 4)).toBe('buttons');
    expect(choiceStyle('tier', 'full', 5)).toBe('dropdown');
    expect(choiceStyle('stage', 'tall', 9)).toBe('buttons');
    expect(choiceStyle('source', 'full', 3)).toBe('dropdown');
    expect(choiceStyle('base', 'tall', 5)).toBe('buttons');
  });
});

describe('tileExtras', () => {
  const values = {
    ...EMPTY_FORM,
    roles: ['Senior Data Analyst'],
    cities: ['Austin', 'New Redmond'],
    dateApplied: '2026-12-31',
    followUp: '',
    notes: 'Pay: $70k\nBenefits: medical\nSchedule: Full-time',
  };
  const extras = (
    key: Parameters<typeof tileExtras>[0],
    size: 'half' | 'full' | 'tall',
    options: string[] = [],
  ) => tileExtras(key, size, values, options, '2026-12-31');

  it('Half shows only the control', () => {
    for (const key of DEFAULT_ORDER)
      expect(extras(key, 'half', ['A'])).toEqual({ lines: [], picks: [] });
  });

  it('Salary: the pay as a range when it is one, and what else the notes say', () => {
    expect(payFacts('Pay: $70k–$90k\nBenefits: medical\nSchedule: Full-time')).toEqual({
      range: { min: 70000, max: 90000 },
      pay: '$70k–$90k',
      chips: ['medical', 'Full-time'],
    });
    expect(payFacts('Pay: $24/hour')).toEqual({ range: null, pay: '$24/hour', chips: [] });
    expect(payFacts('Nice team')).toEqual({ range: null, chips: [] });
  });

  it('dates: the weekday, then quick picks counted from today', () => {
    expect(extras('dateApplied', 'full').lines).toEqual(['Thursday']);
    expect(extras('followUp', 'full').lines).toEqual([]);
    expect(extras('dateApplied', 'tall').picks.map((p) => p.value)).toEqual([
      '2026-12-31',
      '2026-12-30',
    ]);
    expect(extras('followUp', 'tall').picks.map((p) => p.value)).toEqual([
      '2027-01-03',
      '2027-01-07',
      '2027-01-14',
    ]);
  });

  it('role and city: the closest saved ones, without what is already picked', () => {
    expect(extras('role', 'tall', ['Data Analyst ', 'Chef']).picks).toEqual([
      { label: 'Data Analyst', value: 'Data Analyst ' },
    ]);
    expect(
      extras('city', 'tall', ['Redmond', 'New York', 'Austin']).picks.map((p) => p.value),
    ).toEqual(['Redmond', 'New York']);
  });
});

describe('sizeFromDrag', () => {
  const grid = { width: 372, row: 60, gap: 8 };
  const all = ['half', 'full', 'tall'] as const;

  it('snaps to Tall by height, else to Full row by width', () => {
    expect(sizeFromDrag(180, 60, grid, [...all])).toBe('half');
    expect(sizeFromDrag(300, 60, grid, [...all])).toBe('full');
    expect(sizeFromDrag(180, 110, grid, [...all])).toBe('tall');
    expect(sizeFromDrag(180, 110, grid, ['half', 'full'])).toBe('half');
    expect(sizeFromDrag(300, 110, grid, ['half', 'full'])).toBe('full');
  });
});

describe('dragTarget', () => {
  // Role across the top; Salary and Stage side by side; Tier across the bottom.
  const boxes = [
    { key: 'role', left: 0, top: 0, width: 372, height: 60 },
    { key: 'salary', left: 0, top: 68, width: 182, height: 60 },
    { key: 'stage', left: 190, top: 68, width: 182, height: 60 },
    { key: 'tier', left: 0, top: 136, width: 372, height: 60 },
  ] as const;
  const at = (key: 'role' | 'salary' | 'stage' | 'tier', x: number, y: number) =>
    dragTarget([...boxes], key, x, y);

  it('changes place only past the middle of the tile under the pointer', () => {
    expect(at('role', 50, 90)).toBeNull();
    expect(at('role', 50, 110)).toBe(1);
    expect(at('tier', 300, 110)).toBeNull();
    expect(at('tier', 300, 90)).toBe(2);
    expect(at('tier', 50, 20)).toBe(0);
  });

  it('goes by the horizontal middle beside each other', () => {
    expect(at('salary', 250, 72)).toBeNull();
    expect(at('salary', 300, 72)).toBe(2);
    expect(at('stage', 60, 120)).toBe(1);
  });

  it('stays put over itself and over gaps', () => {
    expect(at('role', 50, 30)).toBeNull();
    expect(at('role', 50, 64)).toBeNull();
  });
});

describe('closestOptions', () => {
  const roles = ['Product Manager', 'Data Analyst', 'Associate Product Manager'];

  it('ranks by shared words, without the current value or unrelated ones', () => {
    expect(closestOptions(roles, 'Associate Product Manager')).toEqual(['Product Manager']);
    expect(closestOptions(roles, 'associate  product-manager ')).toEqual(['Product Manager']);
    expect(closestOptions(roles, 'Senior Product Manager, Associate')).toEqual([
      'Associate Product Manager',
      'Product Manager',
    ]);
    expect(closestOptions(roles, '')).toEqual([]);
  });

  it('returns three by default; ties keep the list order', () => {
    const many = ['Data A', 'Data B', 'Data C', 'Data D'];
    expect(closestOptions(many, 'Data X')).toEqual(['Data A', 'Data B', 'Data C']);
    expect(closestOptions(many, 'Data X', 1)).toEqual(['Data A']);
  });
});

describe('fieldLabel', () => {
  it('calls a Base column Resume, and keeps any other name', () => {
    for (const base of ['Base', ' base ']) {
      expect(fieldLabel('base', { base })).toBe('Resume');
      expect(addText('base', { base })).toBe('Add resume');
    }
    expect(fieldLabel('base', {})).toBe('Resume');
    expect(fieldLabel('base', { base: 'CV ' })).toBe('CV');
    expect(addText('base', { base: 'CV ' })).toBe('Add CV');
    expect(addText('salary', { salary: 'Pay' })).toBe('Add salary');
  });
});

describe('editPay', () => {
  it('changes only the amounts in the first Pay line', () => {
    const range = { min: 100000, max: 130000 };
    expect(editPay('Good team\nPay: $95k–$120k/year\nBenefits: $5,000 stipend', range)).toBe(
      'Good team\nPay: $100,000–$130,000/year\nBenefits: $5,000 stipend',
    );
    expect(editPay('Pay: $24–$28/hour', range)).toBe('Pay: $24–$28/hour');
    expect(editPay('No pay listed', range)).toBe('No pay listed');
  });
});
