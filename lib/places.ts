import { cityFromStateText, isRegion, NATIONWIDE, PROVINCES, regionName, STATES } from './regions';
import { matchOption, optionKey } from './schema';

/**
 * Region ID -> city names, largest first (plus a `_source` note). A region ID is a US state (`TX`),
 * a Canadian province (`CA-ON`) or a country (`@GB`; `@CA` is Canada as a whole).
 */
export type CityList = Record<string, string[] | string>;

/** Lower case, single spaces, no accents: "Montréal" and "Montreal" are the same place. */
const lower = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/** Splits a location string into parts: "Remote – Austin, TX (Hybrid)" -> Remote, Austin, TX, Hybrid. */
export function segments(text: string): string[] {
  return text
    .split(/\s*(?:[,·•|;/()]|\s[-–—]\s)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** "Washington, DC" / "Washington D.C." name the city DC, not Washington state. */
const fixDc = (text: string) => text.replace(/\bWashington,?\s+D\.?\s?C\.?(?=$|[\s,)])/gi, 'DC');

/**
 * Compares places while ignoring a trailing state, province or country, so
 * "Redmond, WA", "Redmond WA" and "Redmond Washington" all give "redmond".
 * A name that is only a region keeps it ("Washington" stays "washington").
 */
export function placeKey(text: string): string {
  const words = lower(fixDc(text)).replace(/[,.]/g, ' ').split(/\s+/).filter(Boolean);
  for (;;) {
    if (words.length > 2 && regionName(words.slice(-2).join(' '))) words.splice(-2);
    else if (words.length > 1 && regionName(words.at(-1)!)) words.pop();
    else break;
  }
  return words.join(' ');
}

/** The option naming this city, ignoring case, spacing and a trailing state ("Redmond WA" for "Redmond, WA"). */
export function matchCityOption(options: string[], text: string): string | undefined {
  const exact = matchOption(options, text);
  if (exact) return exact;
  const key = placeKey(text);
  if (key === 'dc') return matchOption(options, 'DC');
  if (!key || isRegion(key)) return undefined;
  return options.find((o) => !isRegion(o) && placeKey(o) === key);
}

/** Place names that are also everyday words in a job page's header line. */
const NOT_CITIES = new Set([
  'mobile',
  'commerce',
  'industry',
  'enterprise',
  'opportunity',
  'independence',
  'liberty',
  'union',
  'normal',
  'security',
  'mission',
  'republic',
  'progress',
  'reading',
  'marketing',
  'sales',
  'design',
  'remote',
  'hybrid',
]);

let indexed: { list: CityList; names: Map<string, string> } | undefined;
function cityNames(list: CityList): Map<string, string> {
  if (indexed?.list === list) return indexed.names;
  const names = new Map<string, string>();
  for (const [st, cities] of Object.entries(list)) {
    if (st.startsWith('_') || !Array.isArray(cities)) continue;
    for (const c of cities) if (!names.has(lower(c))) names.set(lower(c), c);
  }
  indexed = { list, names };
  return names;
}

export interface LocationInput {
  /** Raw location text from the page (ExtractedJob.locationHints). */
  hints: string[];
  /** The extractor's own best guess (ExtractedJob.city). */
  city?: string;
  /** Your Location options minus work types (cities, states, countries). */
  options: string[];
  /** The bundled US city list; optional so tests and old callers work without it. */
  list?: CityList;
  /** IDs of the states, provinces and countries you're looking in (settings.states). */
  states?: string[];
}

/**
 * The city to prefill, in this order:
 * 1. one of your options naming the same city (a trailing state is ignored)
 * 2. the extractor's city
 * 3. "City, ST" / "City, Province" in the page text
 * 4. a bare city name found in the bundled US list ("Seattle")
 * 5. a state or country ("Remote – Texas" -> Texas), but only if it's already one of your options
 *    or a state you're looking in
 * Other new options are only ever cities.
 */
export function resolveLocation({
  hints,
  city,
  options,
  list,
  states = [],
}: LocationInput): string | undefined {
  const wanted = states.map(stateName);
  const texts = [city, ...hints].filter((t): t is string => !!t?.trim()).map(fixDc);
  const parts = texts.flatMap((t) => [t, ...segments(t)]);
  const cityOptions = options.filter((o) => !isRegion(o) || lower(o) === 'dc');

  // 1. An option you already have.
  for (const t of texts) {
    const candidates = [t, cityFromStateText(t), ...segments(t)];
    for (const c of candidates) {
      if (!c || (isRegion(c) && lower(c) !== 'dc')) continue;
      const hit = matchCityOption(cityOptions, c);
      if (hit) return hit;
    }
  }

  // 2. The extractor's guess.
  if (city?.trim() && !isRegion(city)) return city.trim();

  // 3. "City, ST".
  for (const t of texts) {
    const c =
      cityFromStateText(t) ??
      segments(t)
        .map((_, i, s) => cityFromStateText(s.slice(i).join(', ')))
        .find(Boolean);
    if (c) return c;
  }

  // 4. A bare city name from the bundled list.
  if (list) {
    const names = cityNames(list);
    for (const p of parts) {
      const key = lower(p);
      if (NOT_CITIES.has(key) || isRegion(p)) continue;
      const name = names.get(key);
      if (name) return name;
    }
  }

  // 5. A state or country you already use as a location.
  for (const p of parts) {
    if (NATIONWIDE.has(lower(p))) continue;
    // Countries Tachion only knows because you chose them ("Jordan" is also a US city).
    const chosen = wanted.find((w) => lower(w) === lower(p));
    if (chosen) return matchOption(options, chosen) ?? chosen;
    const full = regionName(p);
    if (!full) continue;
    const region = full === STATES.DC ? 'DC' : full;
    const hit =
      matchOption(options, region) ?? matchOption(options, p) ?? wanted.find((w) => w === region);
    if (hit) return hit;
  }
  return undefined;
}

/** Names the browser gives differently than job pages do. */
const COUNTRY_NAMES: Record<string, string> = {
  CD: 'DR Congo',
  CG: 'Republic of the Congo',
  CI: 'Ivory Coast',
  CZ: 'Czech Republic',
  FK: 'Falkland Islands',
  HK: 'Hong Kong',
  MM: 'Myanmar',
  MO: 'Macao',
  PS: 'Palestine',
  TR: 'Turkey',
};
let countryNames: Intl.DisplayNames | undefined;

/**
 * How a state, province or country is written as a location: "Texas", "Ontario", "Japan", but
 * "DC" (Washington is the state).
 */
export function stateName(id: string): string {
  if (id === 'DC') return 'DC';
  if (id.startsWith('CA-')) return PROVINCES[id.slice(3)] ?? id;
  if (id.startsWith('@')) {
    const code = id.slice(1);
    countryNames ??= new Intl.DisplayNames('en', { type: 'region' });
    return COUNTRY_NAMES[code] ?? countryNames.of(code) ?? code;
  }
  return STATES[id] ?? id;
}

/** A state's cities, largest first. Cities named like a state ("Nevada", MO) would be misread. */
export function stateCities(list: CityList, code: string): string[] {
  const cities = list[code];
  if (code === 'DC' || !Array.isArray(cities)) return [];
  return cities.filter((c) => !isRegion(c));
}

/** The largest city of each state, then each second largest, and so on. */
function interleave(lists: string[][]): string[] {
  const out: string[] = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) for (const l of lists) if (l[i]) out.push(l[i]!);
  return out;
}

/** Every US place, and those in the other countries you chose: where you're looking comes first. */
export function rankPlaces(list: CityList | undefined, states: string[]): string[] {
  const others = Object.keys(STATES).filter((c) => !states.includes(c));
  const cities = (codes: string[]) =>
    list ? interleave(codes.map((c) => stateCities(list, c))) : [];
  return [
    ...new Set([
      ...states.map(stateName),
      ...cities(states),
      ...others.map(stateName),
      ...cities(others),
    ]),
  ];
}

/**
 * Places starting with what was typed that aren't among your options yet, an exact name first.
 * `places` comes from rankPlaces and keeps its order.
 */
export function suggestPlaces(
  places: string[],
  query: string,
  options: string[],
  max = 6,
): string[] {
  const q = optionKey(lower(query));
  if (q.length < 2) return [];
  const found: string[] = [];
  const has = placeLookup(options);
  const exact = matchOption(places, query);
  for (const p of exact ? [exact, ...places] : places) {
    if (found.length >= max) break;
    if (!optionKey(lower(p)).startsWith(q) || found.includes(p)) continue;
    if (!has(p)) found.push(p);
  }
  return found;
}

/** Your options already name this place ("Redmond WA" counts for Redmond). */
export function hasPlace(options: string[], place: string): boolean {
  return placeLookup(options)(place);
}

/** hasPlace for many places against the same options: the options are read only once. */
export function placeLookup(options: string[]): (place: string) => boolean {
  const exact = new Set(options.map(optionKey).filter(Boolean));
  const cities = new Set(options.filter((o) => !isRegion(o)).map(placeKey));
  return (place) => {
    if (exact.has(optionKey(place))) return true;
    if (isRegion(place)) return false;
    const key = placeKey(place);
    if (key === 'dc') return exact.has('dc');
    return !!key && !isRegion(key) && cities.has(key);
  };
}
