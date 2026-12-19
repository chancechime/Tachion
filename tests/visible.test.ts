import { describe, expect, it } from 'vitest';
import { unionOfVisible } from '@/lib/visible';

describe('unionOfVisible', () => {
  it('joins the visible strips into one area', () => {
    expect(
      unionOfVisible([
        null,
        { top: 150, bottom: 200, left: 0, right: 800 },
        { top: 200, bottom: 300, left: 0, right: 800 },
        { top: 300, bottom: 340, left: 0, right: 800 },
        null,
      ]),
    ).toEqual({ top: 150, bottom: 340, left: 0, right: 800 });
  });

  it('is null when nothing is on screen (or only empty rects)', () => {
    expect(unionOfVisible([null, null])).toBeNull();
    expect(unionOfVisible([{ top: 10, bottom: 10, left: 0, right: 5 }])).toBeNull();
  });
});
