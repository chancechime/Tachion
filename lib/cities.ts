import type { CityList } from './places';

const loaded = (m: { default: unknown }) => m.default as CityList;

/**
 * The bundled US cities plus those of the chosen provinces and countries (region IDs, see
 * places.ts). Each file is its own chunk, and the world's loads only when it's needed.
 */
export async function loadCityList(regions: string[] = []): Promise<CityList | undefined> {
  const abroad = regions.filter((r) => /^(CA-|@)/.test(r));
  const [us, world] = await Promise.all([
    import('./data/us-cities.json').then(loaded, () => undefined),
    abroad.length ? loadWorld() : undefined,
  ]);
  if (!world) return us;
  return { ...us, ...Object.fromEntries(abroad.map((r) => [r, world[r] ?? []])) };
}

/** Cities of every country but the US; its keys are also the list of countries. */
export function loadWorld(): Promise<CityList | undefined> {
  return import('./data/world-cities.json').then(loaded, () => undefined);
}
