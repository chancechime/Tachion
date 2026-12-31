import { describe, expect, it } from 'vitest';
import { BRAND, GLYPH_SVG, MARK_16_SVG, markOnBlueSvg, markSvg } from '@/lib/brand';

describe('brand mark', () => {
  it('uses the small mark below 24px', () => {
    expect(markSvg(18)).toContain('viewBox="0 0 16 16"');
    expect(markSvg(18)).toContain('width="18"');
    expect(markSvg(24)).toContain('viewBox="0 0 24 24"');
  });
  it('draws no circle background', () => {
    for (const svg of [markSvg(40), MARK_16_SVG, GLYPH_SVG, markOnBlueSvg(96)])
      expect(svg).not.toMatch(/r="(8|12)"/);
  });
  it('puts pale-on-blue art in the job page circle', () => {
    expect(GLYPH_SVG).toContain('width="28"');
    expect(GLYPH_SVG).toContain(BRAND.onBlueSide);
    expect(markOnBlueSvg(96)).toContain(BRAND.onBlueSide);
  });
});
