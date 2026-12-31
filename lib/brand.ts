/**
 * Tachion brand: a blue briefcase with a T on its white front and a yellow "jot" dot
 * (a note just dropped). Source of truth for the mark; the PNG icons in public/icon/ are
 * rendered from these by `npm run assets`.
 */
export const BRAND = {
  blue: '#2f5bd3',
  blueDeep: '#1f3f9e',
  blueSoft: '#e8eefc',
  /** The briefcase's side when it sits on blue. */
  onBlueSide: '#b9cbf8',
  jot: '#ffcf4a',
  ink: '#10131c',
} as const;

/** Main mark, 24 grid: 24px and up. */
const MAIN_ART = `<path d="M9.4 7V4.7a1.7 1.7 0 0 1 1.7-1.7h4.4a1.7 1.7 0 0 1 1.7 1.7V7" fill="none" stroke="${BRAND.blue}" stroke-width="1.9"/><path d="M3 10L6 7.4H21V17.6L18 20.6H3z" fill="${BRAND.blue}" stroke="${BRAND.blue}" stroke-width="3" stroke-linejoin="round"/><rect x="3.2" y="10.2" width="14.2" height="10.2" rx="1.2" fill="#ffffff"/><path d="M6 11.9L13.2 11.9L13.2 14.4L12.1 14.4L11.8 13.4L10.55 13.4L10.55 17.5L11.5 17.5L11.5 18.7L7.7 18.7L7.7 17.5L8.65 17.5L8.65 13.4L7.4 13.4L7.1 14.4L6 14.4z" fill="${BRAND.blue}"/><circle cx="14.7" cy="17.5" r="1.25" fill="${BRAND.jot}"/>`;

/** Small mark, 16 grid: below 24px. Pixel-aligned, plain T, no dot. */
const SMALL_ART = `<path d="M6 4V2.75A.75 .75 0 0 1 6.75 2h4.5a.75 .75 0 0 1 .75 .75V4" fill="none" stroke="${BRAND.blue}" stroke-width="1.6"/><path d="M1.5 6.5L3.5 4.5H14.5V12.5L12.5 14.5H1.5z" fill="${BRAND.blue}" stroke="${BRAND.blue}" stroke-width="2" stroke-linejoin="round"/><rect x="2" y="7" width="10" height="7" fill="#ffffff"/><path d="M4 8h6v2H8v3H6v-3H4z" fill="${BRAND.blue}"/>`;

/** For blue backgrounds, 24 grid: white front, pale blue side. */
const ON_BLUE_ART = `<path d="M9.4 7V4.7a1.7 1.7 0 0 1 1.7-1.7h4.4a1.7 1.7 0 0 1 1.7 1.7V7" fill="none" stroke="#ffffff" stroke-width="1.9"/><path d="M3 10L6 7.4H21V17.6L18 20.6H3z" fill="${BRAND.onBlueSide}" stroke="${BRAND.onBlueSide}" stroke-width="3" stroke-linejoin="round"/><rect x="1.5" y="8.7" width="17" height="13.4" rx="1.8" fill="#ffffff"/><path d="M5.22 11.4L12.78 11.4L12.78 14.03L11.62 14.03L11.31 12.98L10 12.98L10 17.28L10.99 17.28L10.99 18.54L7 18.54L7 17.28L8 17.28L8 12.98L6.69 12.98L6.38 14.03L5.22 14.03z" fill="${BRAND.blue}"/><circle cx="15.2" cy="18.3" r="1.35" fill="${BRAND.jot}"/>`;

const svg = (grid: number, size: number, art: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${grid} ${grid}" width="${size}" height="${size}" aria-hidden="true">${art}</svg>`;

/** The briefcase inside the 48px blue circle on job pages. */
export const GLYPH_SVG = svg(24, 28, ON_BLUE_ART);

/** The mark at any size; small sizes get the simplified drawing. */
export function markSvg(size: number): string {
  return size < 24 ? svg(16, size, SMALL_ART) : svg(24, size, MAIN_ART);
}

/** 16px toolbar version. */
export const MARK_16_SVG = svg(16, 16, SMALL_ART);

/** Mark for blue or dark backgrounds (store images). */
export function markOnBlueSvg(size: number): string {
  return svg(24, size, ON_BLUE_ART);
}
