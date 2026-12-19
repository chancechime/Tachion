import { describe, expect, it } from 'vitest';
import { computeSplitBounds, pickDisplay } from '@/lib/split';

describe('computeSplitBounds', () => {
  it('splits the work area 2/3 : 1/3 with no gap', () => {
    const { left, right } = computeSplitBounds({ left: 0, top: 25, width: 1512, height: 920 });
    expect(left).toEqual({ left: 0, top: 25, width: 1008, height: 920 });
    expect(right).toEqual({ left: 1008, top: 25, width: 504, height: 920 });
  });
  it('respects a display offset', () => {
    const { right } = computeSplitBounds({ left: 1512, top: 0, width: 1920, height: 1080 });
    expect(right.left).toBe(1512 + 1280);
    expect(right.left + right.width).toBe(1512 + 1920);
  });
});

describe('pickDisplay', () => {
  const a = {
    id: 'a',
    bounds: { left: 0, top: 0, width: 1512, height: 982 },
    workArea: { left: 0, top: 25, width: 1512, height: 957 },
  };
  const b = {
    id: 'b',
    bounds: { left: 1512, top: 0, width: 1920, height: 1080 },
    workArea: { left: 1512, top: 0, width: 1920, height: 1080 },
  };
  it('picks the display containing the window center', () => {
    expect(pickDisplay([a, b], { left: 1600, top: 100, width: 800, height: 600 })?.id).toBe('b');
    expect(pickDisplay([a, b], { left: 10, top: 10, width: 800, height: 600 })?.id).toBe('a');
  });
  it('falls back to the first display', () => {
    expect(pickDisplay([a, b], { left: -5000, top: 0, width: 10, height: 10 })?.id).toBe('a');
  });
});
