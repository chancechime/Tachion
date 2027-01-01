import { describe, expect, it } from 'vitest';
import { loadCityList } from '@/lib/cities';
import cityList from '@/lib/data/us-cities.json';
import {
  hasPlace,
  matchCityOption,
  placeKey,
  placeLookup,
  rankPlaces,
  resolveLocation,
  stateCities,
  stateName,
  suggestPlaces,
  type CityList,
} from '@/lib/places';
import { cityFromStateText, regionName } from '@/lib/regions';

const list = cityList as unknown as CityList;
const OPTIONS = [
  'New York',
  'Austin',
  'Redmond WA',
  'Menlo Park CA',
  'Texas',
  'Washington',
  'DC',
  'Canada',
  'United States',
  'Anywhere',
  'Toronto',
];
const resolve = (hints: string[], city?: string, options = OPTIONS) =>
  resolveLocation({ hints, city, options, list });

describe('placeKey', () => {
  it('ignores a trailing state, province or country', () => {
    expect(placeKey('Redmond, WA')).toBe('redmond');
    expect(placeKey('Redmond Washington')).toBe('redmond');
    expect(placeKey('Menlo Park CA')).toBe('menlo park');
    expect(placeKey('Toronto, Ontario, Canada')).toBe('toronto');
    expect(placeKey('Washington')).toBe('washington');
  });
});

describe('matchCityOption', () => {
  it('finds the option with or without the state', () => {
    expect(matchCityOption(OPTIONS, 'Redmond')).toBe('Redmond WA');
    expect(matchCityOption(['Redmond'], 'Redmond, WA')).toBe('Redmond');
    expect(matchCityOption(OPTIONS, 'Menlo Park')).toBe('Menlo Park CA');
  });

  it('never maps a city to a state option', () => {
    expect(matchCityOption(OPTIONS, 'Washington, DC')).toBe('DC');
    expect(matchCityOption(OPTIONS, 'Seattle, Washington')).toBeUndefined();
  });
});

describe('resolveLocation', () => {
  it('reuses your option even when the page adds the state', () => {
    expect(resolve(['Redmond, WA'], 'Redmond')).toBe('Redmond WA');
    expect(resolve(['Austin, Texas, United States'])).toBe('Austin');
    expect(resolve(['New York, NY'])).toBe('New York');
  });

  it('keeps a new city as just the city name', () => {
    expect(resolve(['Bellevue, WA'])).toBe('Bellevue');
    expect(resolve(['Toronto, ON'])).toBe('Toronto');
    expect(resolve(['Halifax, NS'])).toBe('Halifax');
  });

  it('recognizes a bare US city from the bundled list', () => {
    expect(resolve(['Engineering · Seattle · Remote'])).toBe('Seattle');
    expect(resolve(['Paso Robles'])).toBe('Paso Robles');
  });

  it('does not treat departments or everyday words as cities', () => {
    expect(resolve(['Engineering · Product'])).toBeUndefined();
    expect(resolve(['Mobile · Remote'])).toBeUndefined();
  });

  it('falls back to a state or country only when it is one of your options', () => {
    expect(resolve(['Remote – Texas'])).toBe('Texas');
    expect(resolve(['Remote (TX)'])).toBe('Texas');
    expect(resolve(['Remote, Canada'])).toBe('Canada');
    expect(resolve(['Remote – Oregon'])).toBeUndefined();
    expect(resolve(['Remote – Washington'])).toBe('Washington');
  });

  it('never picks a nationwide marker', () => {
    expect(resolve(['Remote (United States)'])).toBeUndefined();
    expect(resolve(['Anywhere'])).toBeUndefined();
  });

  it('prefers a city over the state in the same text', () => {
    expect(resolve(['Austin, Texas'])).toBe('Austin');
    expect(resolve(['Dallas, Texas'])).toBe('Dallas');
  });

  it('reads Washington, DC as DC', () => {
    expect(resolve(['Washington, DC'])).toBe('DC');
    expect(resolve(['Washington, D.C.'])).toBe('DC');
  });

  it('works without the list or options', () => {
    expect(resolveLocation({ hints: ['El Segundo, CA'], options: [] })).toBe('El Segundo');
    expect(resolveLocation({ hints: ['Seattle'], options: [] })).toBeUndefined();
  });
});

describe('cityFromStateText', () => {
  it('takes US states and Canadian provinces, not regions as cities', () => {
    expect(cityFromStateText('Marina del Rey, CA')).toBe('Marina del Rey');
    expect(cityFromStateText('Vancouver, BC')).toBe('Vancouver');
    expect(cityFromStateText('Engineering, Product')).toBeUndefined();
  });
});

describe('states you are looking in', () => {
  const from = (hint: string, states: string[], options: string[] = []) =>
    resolveLocation({ hints: [hint], options, list, states });

  it('are read from a posting before they are in Notion', () => {
    expect(from('Remote – Texas', ['TX'])).toBe('Texas');
    expect(from('Remote (TX)', ['CA', 'TX'])).toBe('Texas');
    expect(from('Remote – Texas', ['CA'])).toBeUndefined();
    expect(from('Washington, DC', ['DC'])).toBe('DC');
    expect(from('Washington, DC', ['WA'])).toBeUndefined();
  });

  it('never win over a city or an option', () => {
    expect(from('Austin, Texas', ['TX'])).toBe('Austin');
    expect(from('Remote – Texas', ['TX'], ['texas '])).toBe('texas ');
  });

  it('come first, with their largest cities', () => {
    const places = rankPlaces(list, ['WA', 'TX']);
    expect(places.slice(0, 4)).toEqual(['Washington', 'Texas', 'Seattle', 'Houston']);
    expect(new Set(places).size).toBe(places.length);
    expect(rankPlaces(undefined, ['TX'])[0]).toBe('Texas');
  });

  it('leave out cities that read as a state', () => {
    expect(stateCities(list, 'DC')).toEqual([]);
    for (const code of Object.keys(list).filter((c) => !c.startsWith('_')))
      for (const c of stateCities(list, code))
        expect(regionName(c) && c !== 'New York').toBeFalsy();
  });
});

describe('suggestPlaces', () => {
  const places = rankPlaces(list, ['WA']);
  it('offers places that start with what was typed, an exact name first', () => {
    expect(suggestPlaces(places, 'sea', [])[0]).toBe('Seattle');
    expect(suggestPlaces(places, 'Kent', [])[0]).toBe('Kent');
    expect(suggestPlaces(places, 'york', [])[0]).toBe('York');
    expect(suggestPlaces(places, 's', [])).toEqual([]);
    expect(suggestPlaces(places, 'san', []).length).toBe(6);
  });
  it('leaves out what you already have, with or without its state', () => {
    expect(suggestPlaces(places, 'redm', ['Redmond WA'])).not.toContain('Redmond');
    expect(hasPlace(['Texas City'], 'Texas')).toBe(false);
  });
});

describe('Canada and other countries', () => {
  const list: CityList = {
    TX: ['Houston', 'Austin'],
    'CA-QC': ['Montréal', 'Quebec City'],
    '@GB': ['London', 'Leeds'],
    '@JO': ['Amman'],
  };

  it('are named as job pages write them', () => {
    expect(['CA-ON', '@CA', '@GB', '@CZ', '@HK', '@TR', 'TX', 'DC'].map(stateName)).toEqual([
      'Ontario',
      'Canada',
      'United Kingdom',
      'Czech Republic',
      'Hong Kong',
      'Turkey',
      'Texas',
      'DC',
    ]);
  });

  it('come first when chosen, and Austin still follows', () => {
    const places = rankPlaces(list, ['CA-QC', '@GB']);
    expect(places.slice(0, 6)).toEqual([
      'Quebec',
      'United Kingdom',
      'Montréal',
      'London',
      'Quebec City',
      'Leeds',
    ]);
    expect(places).toContain('Austin');
    expect(places).not.toContain('Amman');
  });

  it('are found with or without accents', () => {
    expect(suggestPlaces(['Montréal'], 'montre', [])).toEqual(['Montréal']);
    expect(hasPlace(['Montreal, QC'], 'Montréal')).toBe(true);
    expect(resolveLocation({ hints: ['Montreal'], options: [], list })).toBe('Montréal');
  });

  it('are read from a posting once chosen', () => {
    const read = (hint: string, states: string[]) =>
      resolveLocation({ hints: [hint], options: [], list: { TX: ['Houston'] }, states });
    expect(read('Remote – Jordan', ['@JO'])).toBe('Jordan');
    expect(read('Remote – Jordan', [])).toBeUndefined();
    expect(read('Remote, Canada', ['@CA'])).toBe('Canada');
    expect(read('Remote, Ontario', ['CA-ON'])).toBe('Ontario');
  });

  it('load only when chosen', async () => {
    expect(Object.keys((await loadCityList(['TX']))!)).not.toContain('CA-ON');
    const abroad = (await loadCityList(['CA-ON', '@GB', '@CA']))!;
    expect(abroad['CA-ON']).toContain('Toronto');
    expect(abroad['@GB']).toContain('London');
    expect(abroad['@CA']).toEqual([]);
    expect(abroad['@FR']).toBeUndefined();
  });
});

describe('placeLookup', () => {
  it('stays fast with a full column and every US city', async () => {
    const list = (await loadCityList())!;
    const cities = Object.keys(list).flatMap((s) => stateCities(list, s));
    const start = performance.now();
    const has = placeLookup(cities.slice(0, 1000));
    expect(cities.filter(has).length).toBeGreaterThanOrEqual(1000);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
