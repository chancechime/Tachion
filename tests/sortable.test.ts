import { describe, expect, it } from 'vitest';
import { dropIndex, keyAction, move } from '@/lib/sortable';

describe('move', () => {
  it('moves an item down and up', () => {
    expect(move(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(move(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('clamps the target and ignores a bad source', () => {
    expect(move(['a', 'b'], 0, 9)).toEqual(['b', 'a']);
    expect(move(['a', 'b'], 5, 0)).toEqual(['a', 'b']);
  });

  it('does not change the input', () => {
    const list = ['a', 'b'];
    move(list, 0, 1);
    expect(list).toEqual(['a', 'b']);
  });
});

describe('keyAction', () => {
  it('Space or Enter picks up and drops', () => {
    expect(keyAction(' ', false, 0, 3)).toEqual({ type: 'grab' });
    expect(keyAction('Enter', true, 0, 3)).toEqual({ type: 'drop' });
  });

  it('arrows, Home and End move only a picked-up row, within the list', () => {
    expect(keyAction('ArrowDown', false, 0, 3)).toBeNull();
    expect(keyAction('ArrowDown', true, 0, 3)).toEqual({ type: 'move', to: 1 });
    expect(keyAction('ArrowUp', true, 0, 3)).toBeNull();
    expect(keyAction('End', true, 0, 3)).toEqual({ type: 'move', to: 2 });
    expect(keyAction('Home', true, 2, 3)).toEqual({ type: 'move', to: 0 });
  });

  it('Esc cancels a pick-up; other keys are left alone', () => {
    expect(keyAction('Escape', true, 1, 3)).toEqual({ type: 'cancel' });
    expect(keyAction('Escape', false, 1, 3)).toBeNull();
    expect(keyAction('a', true, 1, 3)).toBeNull();
  });
});

describe('dropIndex', () => {
  // Rows 40px tall: middles at 20, 60, 100, 140.
  const middles = [20, 60, 100, 140];

  it('drops above the first row whose middle is below the pointer', () => {
    expect(dropIndex(5, middles, 2)).toBe(0);
    expect(dropIndex(70, middles, 0)).toBe(1);
  });

  it('stays put near its own place and goes last past the end', () => {
    expect(dropIndex(50, middles, 1)).toBe(1);
    expect(dropIndex(70, middles, 1)).toBe(1);
    expect(dropIndex(500, middles, 0)).toBe(3);
  });
});
