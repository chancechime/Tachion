import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';

/** What the mock Anthropic endpoint answers next. `output` is Claude's JSON (output_config format). */
export interface ClaudeReply {
  status: number;
  output?: Record<string, unknown>;
  delayMs?: number;
}

/**
 * Minimal stand-in for the Notion API (2025-09-03) and the Anthropic Messages API,
 * plus job pages to read from.
 */
export interface MockNotion {
  server: Server;
  created: { parent: unknown; properties: Record<string, unknown> }[];
  /** PATCH /v1/pages/{id} requests that were accepted; they also change `created`. */
  updated: { id: string; properties: Record<string, unknown> }[];
  /** True: PATCH /v1/pages/{id} answers with a server error. */
  failUpdates: boolean;
  /** Set per test; see ClaudeReply. */
  claude: ClaudeReply;
  /** Bodies and API keys of the requests the extension sent to /v1/messages. */
  claudeRequests: { apiKey: string; body: { model?: string; messages?: unknown[] } }[];
  /** IDs of pages moved to the trash (PATCH /v1/pages). */
  archived: string[];
  /** True: the duplicate check (query) answers 500. */
  failQuery: boolean;
  /** Databases Tachion created through POST /v1/databases (title + properties). */
  databases: { title: string; properties: Record<string, Record<string, unknown>> }[];
  /** False: /v1/search finds nothing, as before anything is shared with the integration. */
  shared: boolean;
  close: () => Promise<void>;
}

/** The author's tracker with more stages than a track has steps for. */
function manyStages() {
  const names = ['Not Applied ', 'Applied ', 'Phone screen', 'Interview', 'Final round', 'Offer '];
  const options = names.map((name, i) => ({ id: `m-${i}`, name, color: 'blue' }));
  const groups = [
    { id: 'mg-1', name: 'To-do', option_ids: ['m-0'] },
    { id: 'mg-2', name: 'In progress', option_ids: ['m-1', 'm-2', 'm-3', 'm-4'] },
    { id: 'mg-3', name: 'Complete', option_ids: ['m-5'] },
  ];
  const stage = { type: 'status', status: { options, groups } };
  return {
    ...SCHEMA,
    id: 'ds-stages',
    properties: { ...SCHEMA.properties, 'Interview Stage ': stage },
  };
}

/** A posting with no JSON-LD or useful title, so only Claude can fill the fields. */
const PLAIN_JOB = `<!doctype html><html><head><title>Open role</title></head><body>
<h1>Careers</h1>
<p>Contoso is hiring a Product Manager in Seattle. This role is remote-friendly.</p>
<p>Pay: $120,000 - $140,000 per year. Benefits: medical, 401(k). Must-haves: 2+ years in product.</p>
</body></html>`;

/** Options with a color each, as Notion returns them. */
const COLORS = ['orange', 'blue', 'purple', 'green', 'yellow', 'pink'];
const colored = (names: string[]) => names.map((name, i) => ({ name, color: COLORS[i] }));

const APPLY_JOB = `<title>Data Analyst | Wingtip</title>
<script type="application/ld+json">{ "@context": "https://schema.org", "@type": "JobPosting", "title": "Data Analyst",
"hiringOrganization": { "@type": "Organization", "name": "Wingtip" },
"jobLocation": { "@type": "Place", "address": { "addressLocality": "Austin", "addressRegion": "TX" } } }</script>`;

/**
 * Stand-ins for the three sites' postings and confirmations, under /job-greenhouse, /job-lever
 * and /job-ashby (see E2E_HOSTS in lib/applied.ts). Markup follows the live pages; every
 * posting also says "thank you for applying", which must never count.
 */
function applyPage(url: string): string | null {
  const [path = ''] = url.split('?');
  const page = (head: string, body: string) =>
    `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
  const text =
    '<h1>Data Analyst</h1><p>Thank you for applying at Wingtip. Application submitted!</p>';
  const greenhouse =
    '<div class="confirmation"><h1>Thank you for applying.</h1><p>Your application has been received.</p></div>';
  // What candidates' own lists look like: the right words, even the right element.
  if (path === '/job-my-applications')
    return page('<title>My applications</title>', `<h1>My applications</h1>${greenhouse}`);
  if (path.startsWith('/job-greenhouse/'))
    return path.endsWith('/confirmation')
      ? page('<title>Thank you for applying</title>', greenhouse)
      : page(
          APPLY_JOB,
          // Like the real board: the address changes without a reload, then the page is redrawn.
          `${text}<button id="submit" onclick="history.pushState(null, '', location.pathname + '/confirmation');
            setTimeout(() => { document.title = 'Thank you for applying'; document.body.innerHTML = document.getElementById('done').innerHTML; }, 100)">Submit application</button>
            <template id="done">${greenhouse}</template>`,
        );
  if (path.startsWith('/job-lever/')) {
    const job = path.replace(/\/(apply|thanks)$/, '');
    if (path.endsWith('/thanks'))
      return page(
        '<title>Wingtip - Data Analyst</title>',
        '<h2>Data Analyst</h2><h3 data-qa="msg-submit-success">Application submitted!</h3>',
      );
    if (path.endsWith('/apply'))
      return page(
        '<title>Wingtip - Data Analyst</title>',
        `<form action="${job}/thanks"><button id="submit">Submit application</button></form>`,
      );
    return page(APPLY_JOB, `${text}<a id="apply" href="${job}/apply">Apply for this job</a>`);
  }
  if (path.startsWith('/job-ashby/'))
    return page(
      APPLY_JOB,
      `${text}<div id="form"><button id="submit" onclick="document.getElementById('form').innerHTML =
        '<div class=&quot;ashby-application-form-success-container&quot;><div role=&quot;status&quot;>Success</div></div>'">Submit application</button></div>`,
    );
  return null;
}

const SCHEMA = {
  object: 'data_source',
  id: 'ds-mock',
  title: [{ plain_text: 'Job Application Tracker 2025/26' }],
  properties: {
    'Company ': { type: 'title', title: {} },
    'Position/Role': {
      type: 'multi_select',
      multi_select: {
        options: [
          { name: 'IT Specialist' },
          { name: 'Junior Data Analyst' },
          { name: 'Product Manager' },
        ],
      },
    },
    Link: { type: 'url', url: {} },
    Website: { type: 'rich_text', rich_text: {} },
    'Date Applied ': { type: 'date', date: {} },
    'Interview Stage ': {
      type: 'status',
      status: {
        options: [
          { id: 'st-1', name: 'Not Applied ', color: 'default' },
          { id: 'st-2', name: 'Applied ', color: 'blue' },
          { id: 'st-3', name: 'Offer ', color: 'green' },
          { id: 'st-4', name: 'Rejected ', color: 'red' },
        ],
        groups: [
          { id: 'g-1', name: 'To-do', option_ids: ['st-1'] },
          { id: 'g-2', name: 'In progress', option_ids: ['st-2'] },
          { id: 'g-3', name: 'Complete', option_ids: ['st-3', 'st-4'] },
        ],
      },
    },
    Source: {
      type: 'select',
      select: {
        options: colored(['Feed', 'LinkedIn', 'Indeed', 'Handshake', 'Direct', 'Agency']),
      },
    },
    'Location ': {
      type: 'multi_select',
      multi_select: {
        options: ['Hybrid ', 'Remote ', 'On-site ', 'Austin', 'Seattle'].map((name) => ({ name })),
      },
    },
    Salary: { type: 'number', number: { format: 'dollar' } },
    Base: {
      type: 'select',
      select: {
        options: colored(['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL']),
      },
    },
    Tier: {
      type: 'select',
      select: { options: colored(['1 Want', '2 Reachable', '3 Stretch']) },
    },
    'Follow-up': { type: 'date', date: {} },
    Contact: { type: 'rich_text', rich_text: {} },
    'Notes/ Comments/ Benefits': { type: 'rich_text', rich_text: {} },
    // Columns Tachion can't write: they must never be matched or sent.
    'Find people': { type: 'formula', formula: { expression: '""' } },
    Outreach: { type: 'relation', relation: { data_source_id: 'ds-contacts' } },
    'Outreach status': { type: 'rollup', rollup: { function: 'show_original' } },
  },
};

/** A contacts database whose Application column points at the author's tracker. */
const CONTACTS = {
  object: 'data_source',
  id: 'ds-contacts',
  title: [{ plain_text: 'References & Outreach' }],
  properties: {
    Name: { type: 'title', title: {} },
    'Job title': { type: 'rich_text', rich_text: {} },
    Company: { type: 'rich_text', rich_text: {} },
    LinkedIn: { type: 'url', url: {} },
    Email: { type: 'email', email: {} },
    Type: {
      type: 'select',
      select: { options: ['Hiring manager', 'Recruiter', 'Alumni'].map((name) => ({ name })) },
    },
    Status: {
      type: 'status',
      status: {
        options: ['To contact', 'Drafted', 'Sent', 'Replied'].map((name) => ({ name })),
      },
    },
    'Sent on': { type: 'date', date: {} },
    'Follow up on': { type: 'date', date: {} },
    Application: { type: 'relation', relation: { data_source_id: 'ds-mock' } },
  },
};

/** Someone else's tracker: other column names, a status called Status, separate city and remote columns. */
const FOREIGN = {
  object: 'data_source',
  id: 'ds-foreign',
  title: [{ plain_text: 'Applications' }],
  properties: {
    Employer: { type: 'title', title: {} },
    'Job Title': { type: 'rich_text', rich_text: {} },
    URL: { type: 'url', url: {} },
    Status: {
      type: 'status',
      status: { options: [{ name: 'Not started' }, { name: 'Applied' }, { name: 'Interview' }] },
    },
    City: { type: 'rich_text', rich_text: {} },
    'Remote?': {
      type: 'select',
      select: { options: ['Remote', 'Hybrid', 'Onsite'].map((name) => ({ name })) },
    },
    Applied: { type: 'date', date: {} },
    Pay: { type: 'number', number: { format: 'dollar' } },
    Comments: { type: 'rich_text', rich_text: {} },
  },
};

/** A page shared with the integration, to create a tracker in. */
const ROOT_PAGE = {
  object: 'page',
  id: 'page-root',
  parent: { type: 'workspace', workspace: true },
  properties: { title: { type: 'title', title: [{ plain_text: 'Job hunt' }] } },
};

/** Real Notion responses carry `plain_text` on rich text items; requests do not. */
function withPlainText(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    out[k] = v;
    for (const type of ['title', 'rich_text']) {
      const text = (v as Record<string, { text: { content: string } }[] | undefined>)[type];
      if (text) out[k] = { [type]: text.map((t) => ({ ...t, plain_text: t.text.content })) };
    }
  }
  return out;
}

interface Option {
  id?: string;
  name: string;
}
type Column = { type: string } & Record<string, { options?: Option[] } | undefined>;

/** Notion gives every option an ID; the databases above leave most out. */
function withOptionIds<T extends { properties: object }>(source: T | undefined): T | undefined {
  if (!source) return undefined;
  const properties = Object.fromEntries(
    Object.entries(source.properties as Record<string, Column>).map(([name, p]) => {
      const options = p[p.type]?.options;
      if (!options) return [name, p];
      const withIds = options.map((o) => ({ ...o, id: o.id ?? `opt-${o.name}` }));
      return [name, { ...p, [p.type]: { ...p[p.type], options: withIds } }];
    }),
  );
  return { ...source, properties };
}

export function startMockNotion(port: number): Promise<MockNotion> {
  const created: MockNotion['created'] = [];
  const updated: MockNotion['updated'] = [];
  const databases: MockNotion['databases'] = [];
  const archived: string[] = [];
  /** Data sources by ID: the author's tracker, a foreign one, and any created. */
  const sources: Record<
    string,
    { id: string; title: { plain_text: string }[]; properties: object }
  > = {
    'ds-mock': SCHEMA,
    'ds-foreign': FOREIGN,
    'ds-contacts': CONTACTS,
    'ds-stages': manyStages(),
  };
  const claudeRequests: MockNotion['claudeRequests'] = [];
  const mock = {
    claude: { status: 200 } as ClaudeReply,
    shared: true,
    failUpdates: false,
    failQuery: false,
  };
  const jobPage = readFileSync(
    join(import.meta.dirname, '..', 'fixtures', 'job-page.html'),
    'utf8',
  );

  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const json = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const url = req.url ?? '';
      if (req.method === 'GET' && url.startsWith('/not-a-job')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<!doctype html><title>Blog</title><h1>Not a job</h1>');
        return;
      }
      if (req.method === 'GET' && url.startsWith('/company')) {
        // A company careers page (served as http://localhost) embedding a posting from the
        // "job site" origin (127.0.0.1), sized to its content like Ashby's embed script does.
        const params = new URL(url, 'http://x').searchParams;
        const job = params.get('job') ?? 'embedded';
        const src = params.get('frame') ?? `/job?id=${job}&embed=js`;
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html><head><title>Careers | Wingtip</title></head>
<body style="margin:0;font-family:sans-serif">
<h1>Join Wingtip</h1><div style="height:1200px">Company intro</div>
<iframe id="ashby_embed_iframe" title="Job Board" src="http://127.0.0.1:${port}${src}"
  width="100%" height="1600" frameborder="0" scrolling="no"></iframe>
<div style="height:1500px">Footer</div></body></html>`);
        return;
      }
      const applying = req.method === 'GET' ? applyPage(url) : null;
      if (applying) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(applying);
        return;
      }
      if (req.method === 'GET' && url.startsWith('/job-plain')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(PLAIN_JOB);
        return;
      }
      // A posting with bullet points, beside a menu that isn't part of it.
      if (req.method === 'GET' && url.startsWith('/job-bullets')) {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end(
          jobPage.replace(
            '</body>',
            `<nav><ul><li>Experienced hires start here</li></ul></nav><ul>
             <li>3+ years of experience with SQL and Python.</li>
             <li>Comfortable presenting to executives</li></ul></body>`,
          ),
        );
      }
      if (req.method === 'GET' && url.startsWith('/job')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(jobPage);
        return;
      }
      if (req.method === 'GET' && url.startsWith('/v1/models')) {
        if (req.headers['x-api-key'] !== 'test-key')
          return json(401, {
            type: 'error',
            error: { type: 'authentication_error', message: 'invalid x-api-key' },
          });
        return json(200, { data: [{ id: 'mock', type: 'model' }], has_more: false });
      }
      if (req.method === 'POST' && url === '/v1/messages') {
        const apiKey = String(req.headers['x-api-key'] ?? '');
        claudeRequests.push({ apiKey, body: JSON.parse(raw || '{}') });
        const reply = mock.claude;
        setTimeout(() => {
          if (reply.status !== 200 || apiKey !== 'test-key') {
            const status = reply.status !== 200 ? reply.status : 401;
            return json(status, {
              type: 'error',
              error: { type: 'authentication_error', message: 'invalid x-api-key' },
            });
          }
          json(200, {
            id: 'msg_mock',
            type: 'message',
            role: 'assistant',
            model: 'mock',
            stop_reason: 'end_turn',
            content: [{ type: 'text', text: JSON.stringify(reply.output ?? {}) }],
          });
        }, reply.delayMs ?? 0);
        return;
      }
      const token = req.headers.authorization;
      if (token !== 'Bearer test-token' && token !== 'Bearer personal-token') {
        json(401, {
          object: 'error',
          status: 401,
          code: 'unauthorized',
          message: 'API token is invalid.',
        });
        return;
      }
      if (req.method === 'GET' && url === '/v1/users/me') {
        return json(200, {
          object: 'user',
          id: 'bot-1',
          type: 'bot',
          name: 'Tachion',
          bot: {
            owner: { type: token === 'Bearer personal-token' ? 'user' : 'workspace' },
            workspace_name: 'Test Space',
          },
        });
      }
      if (req.method === 'POST' && url === '/v1/search') {
        const body = JSON.parse(raw || '{}');
        const results = !mock.shared
          ? []
          : body.filter?.value === 'page'
            ? [ROOT_PAGE]
            : Object.values(sources)
                .filter((d) => d.id !== 'ds-stages')
                .map((d) => ({ ...d, object: 'data_source' }));
        return json(200, { object: 'list', results, has_more: false, next_cursor: null });
      }
      if (req.method === 'POST' && url === '/v1/databases') {
        const body = JSON.parse(raw);
        const properties = body.initial_data_source.properties as Record<
          string,
          Record<string, unknown>
        >;
        const title = body.title?.[0]?.text?.content ?? '';
        databases.push({ title, properties });
        const id = `ds-new-${databases.length}`;
        // Answer like Notion: each column carries its type.
        sources[id] = {
          id,
          title: [{ plain_text: title }],
          properties: Object.fromEntries(
            Object.entries(properties).map(([name, cfg]) => [
              name,
              { type: Object.keys(cfg)[0], ...cfg },
            ]),
          ),
        };
        // A two-way relation adds its column to the other database.
        for (const cfg of Object.values(properties)) {
          const link = cfg.relation as
            | { data_source_id: string; dual_property?: { synced_property_name?: string } }
            | undefined;
          const other =
            link && (sources[link.data_source_id]?.properties as Record<string, object>);
          if (link?.dual_property && other)
            other[link.dual_property.synced_property_name ?? `Related to ${title}`] = {
              type: 'relation',
              relation: { data_source_id: id },
            };
        }
        return json(200, {
          object: 'database',
          id: `db-new-${databases.length}`,
          data_sources: [{ id, name: title }],
        });
      }
      const ds = url.match(/^\/v1\/data_sources\/([\w-]+)(\/query)?$/);
      if (req.method === 'GET' && ds && !ds[2]) {
        const found = withOptionIds(sources[ds[1]!]);
        return found
          ? json(200, found)
          : json(404, { object: 'error', status: 404, code: 'object_not_found', message: 'nope' });
      }
      // Like Notion: options left out of the update are removed.
      if (req.method === 'PATCH' && ds && !ds[2]) {
        const found = withOptionIds(sources[ds[1]!])!;
        const properties = { ...found.properties } as Record<string, Column>;
        const body = JSON.parse(raw);
        for (const [name, cfg] of Object.entries((body.properties ?? {}) as object)) {
          const column = properties[name]!;
          const now = column[column.type]!.options!;
          const options = (cfg[column.type].options as Option[]).map((o) =>
            o.id ? now.find((n) => n.id === o.id)! : { ...o, id: `opt-${o.name}` },
          );
          properties[name] = { type: column.type, [column.type]: { options } } as Column;
        }
        sources[ds[1]!] = { ...found, properties, title: body.title ?? found.title };
        return json(200, sources[ds[1]!]);
      }
      if (req.method === 'POST' && ds?.[2]) {
        if (mock.failQuery)
          return json(500, { object: 'error', status: 500, code: 'internal', message: 'Down.' });
        const body = JSON.parse(raw || '{}');
        const conditions: { property: string; url?: { equals?: string } }[] = body.filter?.or ?? [
          body.filter,
        ];
        // Same link in the same database, read from whichever column the filter names.
        const hit = created.findIndex(
          (p, i) =>
            !archived.includes(`page-${i + 1}`) &&
            (p.parent as { data_source_id?: string }).data_source_id === ds[1] &&
            conditions.some(
              (c) =>
                (p.properties[c.property] as { url?: string } | undefined)?.url === c.url?.equals,
            ),
        );
        const results =
          hit >= 0
            ? [
                {
                  id: `page-${hit + 1}`,
                  url: `https://www.notion.so/page-${hit + 1}`,
                  created_time: '2026-12-16T00:00:00.000Z',
                  properties: withPlainText(created[hit]!.properties),
                },
              ]
            : [];
        return json(200, { object: 'list', results, has_more: false });
      }
      if (req.method === 'POST' && url === '/v1/pages') {
        const body = JSON.parse(raw);
        created.push(body);
        const id = `page-${created.length}`;
        return json(200, {
          object: 'page',
          id,
          url: `https://www.notion.so/${id}`,
          created_time: new Date().toISOString(),
        });
      }
      const trashed = url.match(/^\/v1\/pages\/([\w-]+)$/);
      if (req.method === 'PATCH' && trashed && JSON.parse(raw || '{}').in_trash === true) {
        archived.push(trashed[1]!);
        return json(200, { object: 'page', id: trashed[1] });
      }
      const patched = url.match(/^\/v1\/pages\/page-(\d+)$/);
      const row = patched && created[Number(patched[1]) - 1];
      if (req.method === 'PATCH' && row) {
        if (mock.failUpdates)
          return json(500, {
            object: 'error',
            status: 500,
            code: 'internal_server_error',
            message: 'Unexpected error occurred.',
          });
        const id = `page-${patched[1]}`;
        const { properties } = JSON.parse(raw);
        updated.push({ id, properties });
        Object.assign(row.properties, properties);
        return json(200, { object: 'page', id, url: `https://www.notion.so/${id}` });
      }
      json(404, {
        object: 'error',
        status: 404,
        code: 'object_not_found',
        message: `No route ${req.method} ${url}`,
      });
    });
  });

  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () =>
      resolve({
        server,
        created,
        updated,
        archived,
        databases,
        claudeRequests,
        get claude() {
          return mock.claude;
        },
        set claude(reply: ClaudeReply) {
          mock.claude = reply;
        },
        get failUpdates() {
          return mock.failUpdates;
        },
        set failUpdates(v: boolean) {
          mock.failUpdates = v;
        },
        get failQuery() {
          return mock.failQuery;
        },
        set failQuery(v: boolean) {
          mock.failQuery = v;
        },
        get shared() {
          return mock.shared;
        },
        set shared(v: boolean) {
          mock.shared = v;
        },
        close: () => new Promise((r) => server.close(() => r())),
      }),
    );
  });
}
