/** US states, Canadian provinces and countries, for reading locations. Small; no city data here. */

export const STATES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};

export const PROVINCES: Record<string, string> = {
  AB: 'Alberta',
  BC: 'British Columbia',
  MB: 'Manitoba',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
  ON: 'Ontario',
  PE: 'Prince Edward Island',
  QC: 'Quebec',
  SK: 'Saskatchewan',
  YT: 'Yukon',
};

export const COUNTRIES = [
  'Argentina',
  'Australia',
  'Austria',
  'Belgium',
  'Brazil',
  'Canada',
  'Chile',
  'China',
  'Colombia',
  'Czech Republic',
  'Denmark',
  'England',
  'Finland',
  'France',
  'Germany',
  'Greece',
  'Hong Kong',
  'Hungary',
  'India',
  'Ireland',
  'Israel',
  'Italy',
  'Japan',
  'Mexico',
  'Netherlands',
  'New Zealand',
  'Norway',
  'Philippines',
  'Poland',
  'Portugal',
  'Romania',
  'Singapore',
  'South Africa',
  'South Korea',
  'Spain',
  'Sweden',
  'Switzerland',
  'Taiwan',
  'Ukraine',
  'United Arab Emirates',
  'United Kingdom',
  'Vietnam',
];

/** Short forms seen on job pages. */
const COUNTRY_ALIASES: Record<string, string> = {
  uk: 'United Kingdom',
  'u.k.': 'United Kingdom',
  'great britain': 'United Kingdom',
  uae: 'United Arab Emirates',
  korea: 'South Korea',
  'the netherlands': 'Netherlands',
};

/** Whole-country or anywhere markers: never used as a location option on their own. */
export const NATIONWIDE = new Set([
  'united states',
  'united states of america',
  'usa',
  'us',
  'u.s.',
  'u.s.a.',
  'america',
  'anywhere',
  'worldwide',
  'global',
  'remote',
  'north america',
]);

const lower = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

const REGION_NAMES = new Map<string, string>();
for (const [abbr, name] of [...Object.entries(STATES), ...Object.entries(PROVINCES)]) {
  REGION_NAMES.set(lower(name), name);
  REGION_NAMES.set(abbr.toLowerCase(), name);
}
for (const c of COUNTRIES) REGION_NAMES.set(lower(c), c);
for (const [alias, c] of Object.entries(COUNTRY_ALIASES)) REGION_NAMES.set(alias, c);

/** "TX" -> "Texas", "uk" -> "United Kingdom", "Ontario" -> "Ontario"; undefined if not a region. */
export function regionName(text: string): string | undefined {
  return REGION_NAMES.get(lower(text).replace(/\.$/, ''));
}

/** Names job pages almost always mean as the city. */
const CITY_FIRST = new Set(['new york']);

/** A state, province, country or nationwide marker ("Texas", "CA", "Canada", "United States"). */
export function isRegion(text: string): boolean {
  const t = lower(text);
  if (CITY_FIRST.has(t)) return false;
  return REGION_NAMES.has(t) || NATIONWIDE.has(t);
}

const abbrs = [...Object.keys(STATES), ...Object.keys(PROVINCES)];
const names = [...Object.values(STATES), ...Object.values(PROVINCES)];
const CITY_REGION_RE = new RegExp(
  `^([A-Z][A-Za-zÀ-ÿ.'-]*(?:\\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ.'-]*){0,3}),\\s*(${abbrs.join('|')}|${names.join('|')})\\b`,
);

/**
 * "El Segundo, CA (Hybrid)" -> "El Segundo"; "Toronto, ON" -> "Toronto".
 * Only US states and Canadian provinces count, so "Engineering, Product" doesn't.
 */
export function cityFromStateText(text: string): string | undefined {
  const city = text.trim().match(CITY_REGION_RE)?.[1];
  return city && !isRegion(city) ? city : undefined;
}
