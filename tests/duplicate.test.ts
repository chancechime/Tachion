import { describe, expect, it, vi } from 'vitest';
import { createNotionClient, NotionError, parseNotionId } from '@/lib/notion';
import { AUTHOR_MAP } from './helpers';

function mockFetch(
  handler: (url: string, init: RequestInit) => { status?: number; body: unknown },
) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const { status = 200, body } = handler(String(url), init ?? {});
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

const page = {
  id: 'page-1',
  url: 'https://www.notion.so/page-1',
  created_time: '2026-12-01T10:00:00.000Z',
  properties: {
    'Company ': { title: [{ plain_text: 'Northwind' }] },
    'Date Applied ': { date: { start: '2026-12-01' } },
  },
};

describe('findByLink', () => {
  it('queries the data source by Link and returns the existing row', async () => {
    const fetch = mockFetch(() => ({ body: { results: [page] } }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    const row = await client.findByLink('ds-1', ['https://a.example/j'], AUTHOR_MAP);

    expect(row).toEqual({
      id: 'page-1',
      url: 'https://www.notion.so/page-1',
      createdTime: page.created_time,
      dateApplied: '2026-12-01',
      company: 'Northwind',
    });
    // The row's Contact, whatever its text is split into.
    const withContact = {
      ...page,
      properties: { Contact: { rich_text: [{ plain_text: 'Ana ' }, { plain_text: 'Ruiz' }] } },
    };
    const again = createNotionClient({
      token: 't',
      base: 'https://mock',
      fetch: mockFetch(() => ({ body: { results: [withContact] } })),
    });
    expect((await again.findByLink('ds-1', ['https://a.example/j'], AUTHOR_MAP))?.contact).toBe(
      'Ana Ruiz',
    );

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://mock/v1/data_sources/ds-1/query');
    expect(JSON.parse(String(init?.body))).toEqual({
      filter: { property: 'Link', url: { equals: 'https://a.example/j' } },
      page_size: 1,
    });
    const headers = init?.headers as Record<string, string>;
    expect(headers['Notion-Version']).toBe('2025-09-03');
    expect(headers.Authorization).toBe('Bearer t');
  });

  it('ORs together distinct links (normalized and raw)', async () => {
    const fetch = mockFetch(() => ({ body: { results: [] } }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    const row = await client.findByLink(
      'ds-1',
      ['https://a/j', 'https://a/j?utm_source=x', 'https://a/j', ''],
      AUTHOR_MAP,
    );
    expect(row).toBeNull();
    const body = JSON.parse(String(fetch.mock.calls[0]![1]?.body));
    expect(body.filter).toEqual({
      or: [
        { property: 'Link', url: { equals: 'https://a/j' } },
        { property: 'Link', url: { equals: 'https://a/j?utm_source=x' } },
      ],
    });
  });

  it.each(['status', 'select'])(
    'returns the row’s stage from a %s column, exactly',
    async (type) => {
      const withStage = {
        ...page,
        properties: {
          ...page.properties,
          'Interview Stage ': { type, [type]: { name: 'Applied ' } },
        },
      };
      const fetch = mockFetch(() => ({ body: { results: [withStage] } }));
      const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
      const row = await client.findByLink('ds-1', ['https://a/j'], AUTHOR_MAP);
      expect(row?.stage).toBe('Applied ');
      const { stage: _, ...noStage } = AUTHOR_MAP;
      expect((await client.findByLink('ds-1', ['https://a/j'], noStage))?.stage).toBeUndefined();
    },
  );

  it('leaves the stage out when the row has none', async () => {
    const empty = {
      ...page,
      properties: { ...page.properties, 'Interview Stage ': { type: 'status', status: null } },
    };
    const fetch = mockFetch(() => ({ body: { results: [empty] } }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    const row = await client.findByLink('ds-1', ['https://a/j'], AUTHOR_MAP);
    expect(row?.stage).toBeUndefined();
  });

  it('skips the request when there is no link', async () => {
    const fetch = mockFetch(() => ({ body: {} }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    expect(await client.findByLink('ds-1', [''], AUTHOR_MAP)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('turns Notion errors into readable messages', async () => {
    const fetch = mockFetch(() => ({
      status: 401,
      body: { object: 'error', code: 'unauthorized', message: 'x' },
    }));
    const client = createNotionClient({ token: 'bad', base: 'https://mock', fetch });
    const err = await client
      .findByLink('ds-1', ['https://a/j'], AUTHOR_MAP)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotionError);
    expect((err as NotionError).status).toBe(401);
    expect((err as Error).message).toMatch(/token/);
  });
});

describe('createPage', () => {
  it('posts to /pages with a data_source_id parent', async () => {
    const fetch = mockFetch(() => ({ body: { id: 'new', url: 'https://www.notion.so/new' } }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    const res = await client.createPage('ds-1', { Link: { url: 'https://a/j' } });
    expect(res).toEqual({ id: 'new', url: 'https://www.notion.so/new' });
    const body = JSON.parse(String(fetch.mock.calls[0]![1]?.body));
    expect(body.parent).toEqual({ type: 'data_source_id', data_source_id: 'ds-1' });
  });
});

describe('updatePage', () => {
  const properties = { 'Interview Stage ': { status: { name: 'Offer ' } } };

  it('patches only the given properties', async () => {
    const fetch = mockFetch(() => ({ body: page }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    await client.updatePage('page-1', properties);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://mock/v1/pages/page-1');
    expect(init?.method).toBe('PATCH');
    expect((init?.headers as Record<string, string>)['Notion-Version']).toBe('2025-09-03');
    expect(JSON.parse(String(init?.body))).toEqual({ properties });
  });

  it('turns Notion errors into readable messages', async () => {
    const fetch = mockFetch(() => ({ status: 429, body: { code: 'rate_limited' } }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    await expect(client.updatePage('page-1', properties)).rejects.toThrow(/rate limiting/);
  });
});

describe('resolveDataSource and getSchema', () => {
  it('falls back from data source to database lookup', async () => {
    const fetch = mockFetch((url) => {
      if (url.includes('/data_sources/'))
        return { status: 404, body: { code: 'object_not_found' } };
      return { body: { data_sources: [{ id: 'ds-from-db' }] } };
    });
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    expect(
      await client.resolveDataSource(
        'https://www.notion.so/me/1a2b3c4d5e6f40718293a4b5c6d7e8f9?v=1',
      ),
    ).toBe('ds-from-db');
    expect(String(fetch.mock.calls[1]![0])).toBe(
      'https://mock/v1/databases/1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9',
    );
  });

  it('normalizes the schema and keeps option names exactly', async () => {
    const fetch = mockFetch(() => ({
      body: {
        id: 'ds-1',
        title: [{ plain_text: 'Job Application Tracker 2025/26' }],
        properties: {
          'Interview Stage ': {
            type: 'status',
            status: { options: [{ name: 'Applied ' }, { name: 'Offer ' }] },
          },
          'Company ': { type: 'title', title: {} },
        },
      },
    }));
    const client = createNotionClient({ token: 't', base: 'https://mock', fetch });
    const schema = await client.getSchema('ds-1');
    expect(schema.title).toBe('Job Application Tracker 2025/26');
    expect(schema.properties['Interview Stage ']).toEqual({
      type: 'status',
      options: ['Applied ', 'Offer '],
    });
    expect(schema.properties['Company ']).toEqual({ type: 'title', options: [] });
  });
});

describe('parseNotionId', () => {
  it.each([
    ['1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9', '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9'],
    ['collection://1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9', '1a2b3c4d-5e6f-4071-8293-a4b5c6d7e8f9'],
    [
      'https://www.notion.so/Tracker-9f8e7d6c5b4a43219a0b1c2d3e4f5a6b?v=abc',
      '9f8e7d6c-5b4a-4321-9a0b-1c2d3e4f5a6b',
    ],
    ['nope', null],
  ])('%s', (input, expected) => {
    expect(parseNotionId(input)).toBe(expected);
  });
});

describe('archivePage', () => {
  it('moves only that page to the trash', async () => {
    const fetch = mockFetch(() => ({ body: page }));
    await createNotionClient({ token: 't', base: 'https://mock', fetch }).archivePage('page-1');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://mock/v1/pages/page-1');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(String(init?.body))).toEqual({ in_trash: true });
  });
});
