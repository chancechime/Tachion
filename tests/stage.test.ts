import { describe, expect, it } from 'vitest';
import { stageProperties } from '@/lib/map';
import type { NormalizedSchema } from '@/lib/schema';

const schema = (type: string, options: string[]): NormalizedSchema => ({
  dataSourceId: 'ds',
  title: '',
  fetchedAt: 0,
  properties: { 'Stage ': { type, options } },
});
const map = { stage: 'Stage ' };

describe('stageProperties', () => {
  it.each(['status', 'select'])('writes a %s column with the exact option name', (type) => {
    expect(stageProperties('Offer ', map, schema(type, ['Applied ', 'Offer ']))).toEqual({
      'Stage ': { [type]: { name: 'Offer ' } },
    });
  });

  it('refuses anything that is not an existing option', () => {
    const s = schema('select', ['Applied ', 'Offer ']);
    for (const stage of ['Offer', 'Hired', ''])
      expect(() => stageProperties(stage, map, s)).toThrow(/isn’t an option/);
  });

  it('refuses when Stage has no usable column', () => {
    const s = schema('select', ['Offer ']);
    expect(() => stageProperties('Offer ', {}, s)).toThrow(/Match Stage/);
    expect(() => stageProperties('Offer ', { stage: 'Gone' }, s)).toThrow(/Match Stage/);
    expect(() => stageProperties('Offer ', map, schema('rich_text', []))).toThrow(/Match Stage/);
  });
});
