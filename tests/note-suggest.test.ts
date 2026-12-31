import { describe, expect, it } from 'vitest';
import { factLines, suggestNote } from '@/lib/note-suggest';

const source = {
  facts: ['Pay: $95,000–$120,000/year', 'Benefits: medical, 401(k)', 'Schedule: Full-time'],
  bullets: ['3+ years of experience with SQL and Python', 'Comfortable presenting to executives'],
};
/** Suggestion with the caret at `|`. */
const at = (text: string) => suggestNote(text.replace('|', ''), text.indexOf('|'), source);

describe('suggestNote', () => {
  it('offers the next fact the notes don’t have on an empty line', () => {
    expect(at('|')).toBe('Pay: $95,000–$120,000/year');
    expect(at('Pay: about $100k\n|')).toBe('Benefits: medical, 401(k)');
    expect(at('|\nPay: $90k\nBenefits: dental')).toBe('Schedule: Full-time');
    expect(at('Pay: 1\nBenefits: 2\nSchedule: 3\n|')).toBe('');
  });

  it('finishes a fact, keeping what was typed', () => {
    expect(at('be|')).toBe('nefits: medical, 401(k)');
    expect(at('Benefits: med|')).toBe('ical, 401(k)');
    expect(at('- Sched|')).toBe('ule: Full-time');
    expect(at('Good team\nBen|\nCall Friday')).toBe('efits: medical, 401(k)');
  });

  it('finishes a bullet of the posting, from its start or a word inside it', () => {
    expect(at('Must-haves: 3+ y|')).toBe('ears of experience with SQL and Python');
    expect(at('Ask about presenting|')).toBe('');
    expect(at('Ask: presenting|')).toBe(' to executives');
    expect(at('SQL and|')).toBe(' Python');
    // Inside a word doesn't count.
    expect(at('able|')).toBe('');
  });

  it('stays quiet in the middle of a line, for too little text, and for what’s there already', () => {
    expect(at('Bene| team')).toBe('');
    expect(at('b|')).toBe('');
    expect(at('SQ|')).toBe('');
    expect(at('Benefits: medical, 401(k)|')).toBe('');
    expect(at('Comfortable presenting to executives\nComfortable|')).toBe('');
    expect(suggestNote('', 0, { facts: [], bullets: [] })).toBe('');
  });
});

it('factLines keeps labeled lines once, the first source first', () => {
  expect(factLines('Pay: $1\nGreat team', undefined, 'Benefits: x\nPay: $1')).toEqual([
    'Pay: $1',
    'Benefits: x',
  ]);
});
