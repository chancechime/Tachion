import type { CityList } from './places';

/** The bundled US city list, in its own chunk so it loads only where it's needed. */
export function loadCityList(): Promise<CityList | undefined> {
  return import('./data/us-cities.json').then(
    (m) => m.default as unknown as CityList,
    () => undefined,
  );
}
