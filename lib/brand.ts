/**
 * Tachion brand: a blue circle with a white T and a yellow "jot" dot (a note just dropped).
 * Source of truth for the mark; the PNG icons in public/icon/ are rendered from these
 * by `npm run assets`.
 */
export const BRAND = {
  blue: '#2f5bd3',
  blueDeep: '#1f3f9e',
  blueSoft: '#e8eefc',
  jot: '#ffcf4a',
  ink: '#10131c',
} as const;

/** The T and dot alone (currentColor + jot yellow), sized to fill a 48px blue circle like the icon. */
export const GLYPH_SVG = `<svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><path d="M6.5 7.5h9M11 7.5v9.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="16.6" cy="15.6" r="2" fill="${BRAND.jot}"/></svg>`;

/** Full mark (circle included), any size. */
export function markSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${BRAND.blue}"/><path d="M6.5 7.5h9M11 7.5v9.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16.6" cy="15.6" r="2" fill="${BRAND.jot}"/></svg>`;
}

/** 16px toolbar version: pixel-aligned, heavier strokes, bigger dot. */
export const MARK_16_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="8" fill="${BRAND.blue}"/><path d="M3.5 4h7.5v2H8v7H6V6H3.5z" fill="#fff"/><circle cx="11.6" cy="11.4" r="1.8" fill="${BRAND.jot}"/></svg>`;

/** Mark for blue or dark backgrounds: white circle, blue T, yellow dot (store images). */
export function markOnBlueSvg(size: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#fff"/><path d="M6.5 7.5h9M11 7.5v9.5" fill="none" stroke="${BRAND.blue}" stroke-width="2.6" stroke-linecap="round"/><circle cx="16.6" cy="15.6" r="2" fill="${BRAND.jot}"/></svg>`;
}
