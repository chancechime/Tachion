import { describe, expect, it } from 'vitest';
import cityList from '@/lib/data/us-cities.json';
import { matchCityOption, placeKey, resolveLocation, type CityList } from '@/lib/places';
import { cityFromStateText } from '@/lib/regions';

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
