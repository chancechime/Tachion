import type { FieldMap } from './fields';
import { cleanOptionName } from './map';
import { optionKey, type NormalizedProperty, type NormalizedSchema } from './schema';

export const NOTION_VERSION = '2025-09-03';

/** Always api.notion.com, except in the e2e build where WXT_NOTION_BASE points at a local mock. */
export function notionBase(): string {
  const override = (import.meta as { env?: Record<string, string | undefined> }).env
    ?.WXT_NOTION_BASE;
  return override || 'https://api.notion.com';
}

export class NotionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'NotionError';
  }
}

export interface NotionClientOptions {
  token: string;
  base?: string;
  fetch?: typeof fetch;
}

export interface ExistingRow {
  id: string;
  url: string;
  createdTime: string;
  dateApplied?: string;
  company?: string;
  /** Text of the mapped Contact column. */
  contact?: string;
  /** Option name of the mapped Stage column, exactly as in Notion. */
  stage?: string;
}

export interface CreatedPage {
  id: string;
  url: string;
}

/** A database or page the integration can see, for pickers. */
export interface NotionItem {
  id: string;
  title: string;
}

/**
 * `personal`: a personal access token, which reaches everything its owner can. `connection`: an
 * internal connection's token, which only reaches pages shared with it.
 */
export type TokenKind = 'personal' | 'connection';

/** Where personal access tokens are made. */
export const TOKENS_URL = 'https://www.notion.so/developers/tokens';

/** Start of the message for a token Notion no longer (or never did) accept. */
const TOKEN_REJECTED = 'Notion rejected the token.';
export const isTokenRejected = (message: string) => message.startsWith(TOKEN_REJECTED);

/** Who the token belongs to. */
export interface TokenInfo {
  workspace: string;
  bot: string;
  kind: TokenKind;
}

/** Accepts a raw ID (dashed or not), a notion.so URL, or a collection:// URL. Returns a dashed UUID. */
export function parseNotionId(input: string): string | null {
  const s = input.trim();
  const m =
    s.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i) ??
    s.match(/([0-9a-f]{32})(?![0-9a-f])/i);
  if (!m) return null;
  const hex = m[1]!.replace(/-/g, '').toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function friendlyMessage(status: number, code: string, message: string): string {
  if (status === 401)
    return `${TOKEN_REJECTED} If it expired or was removed, make a new one and paste it in Tachion’s options.`;
  if (status === 404 || code === 'object_not_found')
    return 'Notion could not find the database. Check that it still exists and that you can open it. If your token is from an internal connection, add the connection to the database (••• → Connections).';
  if (status === 429) return 'Notion is rate limiting requests. Try again in a moment.';
  return message || `Notion request failed (${status}).`;
}

export function createNotionClient(opts: NotionClientOptions) {
  const base = opts.base ?? notionBase();
  const doFetch = opts.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${base}/v1${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${opts.token}`,
          'Notion-Version': NOTION_VERSION,
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new NotionError('Could not reach Notion. Check your connection.', 0, 'network');
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const code = String(json.code ?? '');
      throw new NotionError(
        friendlyMessage(res.status, code, String(json.message ?? '')),
        res.status,
        code,
      );
    }
    return json as T;
  }

  /** Resolves a database or data source ID to a data source ID. */
  async function resolveDataSource(idOrUrl: string): Promise<string> {
    const id = parseNotionId(idOrUrl);
    if (!id)
      throw new NotionError('That does not look like a Notion ID or URL.', 400, 'invalid_id');
    try {
      const ds = await request<{ id: string }>('GET', `/data_sources/${id}`);
      return ds.id;
    } catch (err) {
      if (!(err instanceof NotionError) || (err.status !== 404 && err.status !== 400)) throw err;
    }
    const db = await request<{ data_sources?: { id: string }[] }>('GET', `/databases/${id}`);
    const first = db.data_sources?.[0]?.id;
    if (!first) throw new NotionError('That database has no data sources.', 404, 'no_data_source');
    return first;
  }

  async function getSchema(dataSourceId: string): Promise<NormalizedSchema> {
    const ds = await request<{
      id: string;
      title?: { plain_text?: string }[];
      properties: Record<string, Record<string, unknown> & { type: string }>;
    }>('GET', `/data_sources/${dataSourceId}`);
    return normalizeSchema(ds);
  }

  /**
   * Adds options to a select or multi-select column, skipping those `lookup` finds already there.
   * Notion removes every option an update leaves out, so this reads the column right before,
   * sends all of its options back by ID, and checks that none is missing afterwards.
   */
  async function addOptions(
    dataSourceId: string,
    column: string,
    names: string[],
    lookup: (options: string[]) => (name: string) => boolean,
  ): Promise<NormalizedSchema> {
    const path = `/data_sources/${dataSourceId}`;
    const before = await request<RawDataSource>('GET', path);
    const prop = before.properties[column];
    if (prop?.type !== 'select' && prop?.type !== 'multi_select')
      throw new NotionError(`“${column.trim()}” can’t hold options.`, 400, 'not_options');
    const type = prop.type;
    const existing = optionsIn(prop);
    if (existing.some((o) => !o.id))
      throw new NotionError('Notion’s answer was incomplete. Nothing was changed.', 0, 'no_ids');

    const has = lookup(existing.map((o) => o.name));
    const added: string[] = [];
    const seen = new Set<string>();
    for (const raw of names) {
      const name = cleanOptionName(raw).trim();
      if (!name || seen.has(optionKey(name)) || has(name)) continue;
      seen.add(optionKey(name));
      added.push(name);
    }
    if (!added.length) return normalizeSchema(before);
    if (existing.length + added.length > MAX_OPTIONS)
      throw new NotionError(
        `Notion allows ${MAX_OPTIONS.toLocaleString('en-US')} options in a column. Choose fewer places.`,
        400,
        'too_many_options',
      );

    await request('PATCH', path, {
      properties: {
        [column]: {
          [type]: {
            options: [
              ...existing.map((o) => ({ id: o.id })),
              ...added.map((name, i) => ({
                name,
                color: OPTION_COLORS[(existing.length + i) % OPTION_COLORS.length],
              })),
            ],
          },
        },
      },
    });
    const after = await request<RawDataSource>('GET', path);
    const now = after.properties[column] ? optionsIn(after.properties[column]) : [];
    const ids = new Set(now.map((o) => o.id));
    const lost = existing.filter((o) => !ids.has(o.id)).map((o) => o.name.trim());
    if (lost.length)
      throw new NotionError(
        `Notion no longer lists ${lost.join(', ')} in “${column.trim()}”. Check that column in Notion before adding more.`,
        500,
        'options_lost',
      );
    return normalizeSchema(after);
  }

  /** Same Link already logged? Uses the mapped Link column (and Company / Date / Stage columns for the banner). */
  async function findByLink(
    dataSourceId: string,
    links: string[],
    map: FieldMap,
  ): Promise<ExistingRow | null> {
    const unique = [...new Set(links.filter(Boolean))];
    if (unique.length === 0 || !map.link) return null;
    const conditions = unique.map((l) => ({ property: map.link!, url: { equals: l } }));
    const res = await request<{ results: NotionPage[] }>(
      'POST',
      `/data_sources/${dataSourceId}/query`,
      {
        filter: conditions.length === 1 ? conditions[0] : { or: conditions },
        page_size: 1,
      },
    );
    const page = res.results[0];
    return page ? toExistingRow(page, map) : null;
  }

  async function createPage(
    dataSourceId: string,
    properties: Record<string, unknown>,
  ): Promise<CreatedPage> {
    const page = await request<NotionPage>('POST', '/pages', {
      parent: { type: 'data_source_id', data_source_id: dataSourceId },
      properties,
    });
    return { id: page.id, url: page.url };
  }

  /** Changes the given columns of a row; the others stay as they are. */
  async function updatePage(id: string, properties: Record<string, unknown>): Promise<void> {
    await request<NotionPage>('PATCH', `/pages/${id}`, { properties });
  }

  /** Moves a page to Notion's trash, where it can be restored. */
  async function archivePage(id: string): Promise<void> {
    await request('PATCH', `/pages/${id}`, { in_trash: true });
  }

  /** Checks the token; Notion answers with the integration (bot) and its workspace. */
  async function me(): Promise<TokenInfo> {
    const u = await request<{
      name?: string;
      bot?: { workspace_name?: string; owner?: { type?: string } };
    }>('GET', '/users/me');
    return {
      workspace: u.bot?.workspace_name ?? '',
      bot: u.name ?? '',
      kind: u.bot?.owner?.type === 'user' ? 'personal' : 'connection',
    };
  }

  /**
   * Databases (data sources) or pages the token can see, up to `limit`, most recently edited first.
   * A personal token also sees every row of every database, so the search stops after 10 requests.
   */
  async function search(kind: 'data_source' | 'page', limit = 100): Promise<NotionItem[]> {
    const out: NotionItem[] = [];
    let cursor: string | undefined;
    let requests = 0;
    do {
      requests++;
      const res = await request<{
        results: SearchResult[];
        has_more?: boolean;
        next_cursor?: string | null;
      }>('POST', '/search', {
        filter: { property: 'object', value: kind },
        sort: { direction: 'descending', timestamp: 'last_edited_time' },
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      });
      for (const r of res.results) {
        // Rows of a database are pages too; only standalone pages can hold a new database.
        if (kind === 'page' && /database|data_source/.test(r.parent?.type ?? '')) continue;
        if (r.archived || r.in_trash) continue;
        out.push({ id: r.id, title: itemTitle(r) || 'Untitled' });
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor && out.length < limit && requests < 10);
    return out.slice(0, limit);
  }

  /** Creates a database under a page shared with the integration; returns its data source ID. */
  async function createDatabase(
    parentPageId: string,
    title: string,
    properties: Record<string, unknown>,
  ): Promise<string> {
    const db = await request<{ id: string; data_sources?: { id: string }[] }>(
      'POST',
      '/databases',
      {
        parent: { type: 'page_id', page_id: parentPageId },
        title: [{ type: 'text', text: { content: title } }],
        initial_data_source: { properties },
      },
    );
    return db.data_sources?.[0]?.id ?? (await resolveDataSource(db.id));
  }

  return {
    request,
    resolveDataSource,
    getSchema,
    addOptions,
    findByLink,
    createPage,
    updatePage,
    archivePage,
    me,
    search,
    createDatabase,
  };
}

interface RawDataSource {
  id: string;
  title?: { plain_text?: string }[];
  properties: Record<string, Record<string, unknown> & { type: string }>;
}

const optionsIn = (prop: Record<string, unknown> & { type: string }) =>
  (prop[prop.type] as { options?: { id?: string; name: string }[] } | undefined)?.options ?? [];

/** Notion's limit for one column. */
export const MAX_OPTIONS = 1000;
const OPTION_COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'brown', 'red'];

export type NotionClient = ReturnType<typeof createNotionClient>;

interface NotionPage {
  id: string;
  url: string;
  created_time: string;
  properties?: Record<string, Record<string, unknown>>;
}

interface SearchResult {
  id: string;
  archived?: boolean;
  in_trash?: boolean;
  parent?: { type?: string };
  title?: { plain_text?: string }[];
  properties?: Record<string, { type?: string; title?: { plain_text?: string }[] }>;
}

/** A data source's own title, or a page's title property. */
function itemTitle(r: SearchResult): string {
  const rich = r.title ?? Object.values(r.properties ?? {}).find((p) => p.type === 'title')?.title;
  return (rich ?? [])
    .map((t) => t.plain_text ?? '')
    .join('')
    .trim();
}

function toExistingRow(page: NotionPage, map: FieldMap): ExistingRow {
  const props = page.properties ?? {};
  const date = (map.dateApplied ? props[map.dateApplied]?.date : undefined) as
    { start?: string } | null | undefined;
  const title = (map.company ? props[map.company]?.title : undefined) as
    { plain_text?: string }[] | undefined;
  const contact = (map.contact ? props[map.contact]?.rich_text : undefined) as
    { plain_text?: string }[] | undefined;
  const text = (rich?: { plain_text?: string }[]) =>
    rich?.map((t) => t.plain_text ?? '').join('') || undefined;
  const stage = (map.stage ? props[map.stage] : undefined) as
    { status?: { name?: string } | null; select?: { name?: string } | null } | undefined;
  return {
    id: page.id,
    url: page.url,
    createdTime: page.created_time,
    dateApplied: date?.start,
    company: text(title),
    contact: text(contact),
    stage: (stage?.status ?? stage?.select)?.name,
  };
}

export function normalizeSchema(ds: {
  id: string;
  title?: { plain_text?: string }[];
  properties: Record<string, Record<string, unknown> & { type: string }>;
}): NormalizedSchema {
  const properties: Record<string, NormalizedProperty> = {};
  for (const [name, prop] of Object.entries(ds.properties)) {
    const typed = prop[prop.type] as
      | {
          options?: { id?: string; name: string; color?: string }[];
          groups?: { name: string; option_ids?: string[] }[];
          data_source_id?: string;
        }
      | undefined;
    const options = typed?.options ?? [];
    const colors = Object.fromEntries(
      options.flatMap((o) => (o.color ? [[o.name, o.color] as const] : [])),
    );
    const groups = (typed?.groups ?? []).map((g) => ({
      name: g.name,
      options: options.filter((o) => o.id && g.option_ids?.includes(o.id)).map((o) => o.name),
    }));
    properties[name] = {
      type: prop.type,
      options: options.map((o) => o.name),
      ...(Object.keys(colors).length > 0 && { colors }),
      ...(groups.length > 0 && { groups }),
      ...(prop.type === 'relation' && { relatedTo: typed?.data_source_id }),
    };
  }
  return {
    dataSourceId: ds.id,
    title: (ds.title ?? []).map((t) => t.plain_text ?? '').join(''),
    properties,
    fetchedAt: Date.now(),
  };
}
