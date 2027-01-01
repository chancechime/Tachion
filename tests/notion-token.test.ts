import { describe, expect, it, vi } from 'vitest';
import { createNotionClient, isTokenRejected } from '@/lib/notion';

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const client = (fetch: typeof globalThis.fetch) =>
  createNotionClient({ token: 't', base: 'http://notion.test', fetch });

describe('token kind', () => {
  it.each([
    ['user', 'personal'],
    ['workspace', 'connection'],
    [undefined, 'connection'],
  ])('owner %s is a %s token', async (type, kind) => {
    const me = await client(async () => reply({ bot: { owner: { type } } })).me();
    expect(me.kind).toBe(kind);
  });

  it('recognizes a token Notion no longer accepts, and only that', async () => {
    const message = (status: number) =>
      client(async () => reply({ message: 'no' }, status))
        .me()
        .then(
          () => '',
          (e: Error) => e.message,
        );
    expect(isTokenRejected(await message(401))).toBe(true);
    expect(isTokenRejected(await message(403))).toBe(false);
  });
});

describe('search', () => {
  const page = (id: string, type = 'page_id') => ({ id, parent: { type }, properties: {} });

  it('stops after 10 requests when everything it finds is a row', async () => {
    const fetch = vi.fn(async () =>
      reply({ results: [page('row', 'data_source_id')], has_more: true, next_cursor: 'c' }),
    );
    expect(await client(fetch).search('page')).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(10);
  });

  it('returns no more than the limit', async () => {
    const fetch = vi.fn(async () =>
      reply({ results: [page('a'), page('b'), page('c')], has_more: true, next_cursor: 'c' }),
    );
    expect((await client(fetch).search('page', 2)).map((p) => p.id)).toEqual(['a', 'b']);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
