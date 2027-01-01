import { describe, expect, it } from 'vitest';
import { createNotionClient } from '@/lib/notion';
import { placeLookup } from '@/lib/places';

interface Option {
  id?: string;
  name: string;
  color?: string;
}

/** A column that, like Notion, removes the options an update leaves out. */
function notion(start: Option[], type = 'multi_select', after?: (o: Option[]) => Option[]) {
  let options = start;
  const patches: Option[][] = [];
  const fetch = async (_url: unknown, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      const sent: Option[] = JSON.parse(String(init.body)).properties['Location '][type].options;
      patches.push(sent);
      options = sent.map((o) =>
        o.id ? options.find((x) => x.id === o.id)! : { ...o, id: o.name },
      );
      if (after) options = after(options);
    }
    return Response.json({
      id: 'ds',
      properties: { 'Location ': { type, [type]: { options } } },
    });
  };
  const client = createNotionClient({ token: 't', base: 'https://mock', fetch: fetch as never });
  return {
    patches,
    add: (names: string[]) => client.addOptions('ds', 'Location ', names, placeLookup),
  };
}

const START = [
  { id: 'a', name: 'Remote ', color: 'green' },
  { id: 'b', name: 'Redmond WA', color: 'red' },
];

describe('addOptions', () => {
  it('sends every existing option back by ID and adds the new ones after them', async () => {
    const n = notion(START);
    const schema = await n.add(['Seattle', 'Texas']);
    expect(schema.properties['Location ']!.options).toEqual([
      'Remote ',
      'Redmond WA',
      'Seattle',
      'Texas',
    ]);
    expect(n.patches[0]!.slice(0, 2)).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('skips places already there or repeated, and changes nothing when none is new', async () => {
    const n = notion(START);
    await n.add(['Redmond', 'Seattle', 'seattle', ' ']);
    expect(n.patches[0]!.map((o) => o.name)).toEqual([undefined, undefined, 'Seattle']);
    await n.add(['Redmond']);
    expect(n.patches).toHaveLength(1);
  });

  it('changes nothing when an option has no ID, the column is text, or the list is full', async () => {
    const noId = notion([{ name: 'Remote ' }]);
    await expect(noId.add(['Seattle'])).rejects.toThrow('Nothing was changed');
    const text = notion([], 'rich_text');
    await expect(text.add(['Seattle'])).rejects.toThrow('can’t hold options');
    const full = notion(Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, name: `P${i}` })));
    await expect(full.add(['Seattle'])).rejects.toThrow('1,000');
    for (const n of [noId, text, full]) expect(n.patches).toHaveLength(0);
  });

  it('says so if an option is gone afterwards', async () => {
    const n = notion(START, 'multi_select', (o) => o.filter((x) => x.id !== 'b'));
    await expect(n.add(['Seattle'])).rejects.toThrow('Redmond WA');
  });
});
