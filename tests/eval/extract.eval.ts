/**
 * Scores the built-in page reader (lib/extract.ts) and the Base rules (lib/base.ts) on the
 * same cases as the Claude eval. Free and offline: no key, no network.
 * Run: npm run eval   (EXTRACT_MIN sets a floor; default 0 = report only)
 */
import { describe, expect, it } from 'vitest';
import { baseFromTitle } from '@/lib/base';
import cityList from '@/lib/data/us-cities.json';
import { extractFromDocument } from '@/lib/extract';
import { resolveLocation, type CityList } from '@/lib/places';
import { BASE_OPTIONS, options, pageHtml, score } from './score';

describe('Built-in extraction (no Claude)', () => {
  it('scores each field', async () => {
    const share = await score((c) => {
      const doc = new DOMParser().parseFromString(pageHtml(c.page), 'text/html');
      const job = extractFromDocument(doc, c.url);
      return {
        ...job,
        // Same city resolution as the form: your options, then the bundled US list.
        city: resolveLocation({
          hints: job.locationHints ?? [],
          city: job.city,
          options: options.cities ?? [],
          list: cityList as unknown as CityList,
        }),
        // The form falls back to the last Base used; GENERAL stands in for that here.
        base: baseFromTitle(job.role ? [job.role] : [], BASE_OPTIONS) ?? 'GENERAL',
      };
    });
    expect(share).toBeGreaterThanOrEqual(Number(process.env.EXTRACT_MIN ?? 0));
  });
});
