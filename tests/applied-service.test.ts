import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createAppliedService, type AppliedSender } from '@/lib/applied-service';
import type { AppliedView } from '@/lib/applied';
import { NotionError, type NotionClient } from '@/lib/notion';
import type { NormalizedSchema } from '@/lib/schema';
import {
  getDrafts,
  getTally,
  newTrackerDb,
  saveDraft,
  saveSettings,
  setCachedSchema,
  type Settings,
} from '@/lib/storage';
import { EMPTY_FORM } from '@/lib/map';
import { AUTHOR_MAP } from './helpers';

// Settings are written under a browser lock, which the test environment doesn't have.
vi.stubGlobal('navigator', {
  locks: { request: (_name: string, fn: () => Promise<unknown>) => fn() },
});

const GH = 'https://job-boards.greenhouse.io/acme/jobs/123';
const DONE = `${GH}/confirmation`;
const JOB = { company: 'Acme', role: 'IT Specialist', salary: 70000, via: ['jsonld'] };

const col = (type: string, options: string[] = []) => ({ type, options });
const SCHEMA: NormalizedSchema = {
  dataSourceId: 'ds',
  title: 'Tracker',
  fetchedAt: 0,
  properties: {
    'Company ': col('title'),
    'Position/Role': col('multi_select', ['IT Specialist ']),
    Link: col('url'),
    Website: col('rich_text'),
    'Date Applied ': col('date'),
    'Interview Stage ': col('status', ['Applied ']),
    Source: col('select', ['Direct']),
    'Location ': col('multi_select', ['Remote ']),
    Salary: col('number'),
    Base: col('select', ['SUPPORT']),
    Tier: col('select', ['1 Want']),
    'Follow-up': col('date'),
    Contact: col('rich_text'),
    'Notes/ Comments/ Benefits': col('rich_text'),
  },
};

let rows: { id: string; url: string; properties: Record<string, unknown> }[];
let archived: string[];
let notion: {
  findByLink: ReturnType<typeof vi.fn>;
  createPage: ReturnType<typeof vi.fn>;
  archivePage: ReturnType<typeof vi.fn>;
};
let service: ReturnType<typeof createAppliedService>;

/** A new service over the same storage, as after a service worker restart. */
function start() {
  service = createAppliedService({
    client: () => notion as unknown as NotionClient,
    loadSchema: async (_n, db) => ({ schema: SCHEMA, db }),
  });
}

const from = (url: string, tabId = 1, frameId = 0, tabUrl = url): AppliedSender => ({
  url,
  frameId,
  tab: { id: tabId, url: tabUrl },
});
const visit = (href = GH, job: unknown = JOB, sender = from(href)) =>
  service.handle({ type: 'appliedVisit', href, job: job as never }, sender);
const call = (
  type: 'appliedDetected' | 'appliedSave' | 'appliedUndo' | 'appliedDismiss',
  href = DONE,
  sender = from(href),
) => service.handle({ type, href }, sender) as Promise<AppliedView>;

const configure = (patch: Partial<Settings> = {}) =>
  saveSettings({
    notionToken: 't',
    databases: [{ ...newTrackerDb('ds', 'Tracker'), map: AUTHOR_MAP, defaultStage: 'Applied ' }],
    activeDb: 'ds',
    ...patch,
  });
const silent = () => configure({ appliedSilent: ['greenhouse'] });

beforeEach(async () => {
  fakeBrowser.reset();
  rows = [];
  archived = [];
  notion = {
    findByLink: vi.fn(async (_ds: string, links: string[]) => {
      const hit = rows.find((r) => links.includes((r.properties.Link as { url: string }).url));
      return hit
        ? { id: hit.id, url: hit.url, createdTime: '', dateApplied: '2026-12-16', company: 'Acme' }
        : null;
    }),
    createPage: vi.fn(async (_ds: string, properties: Record<string, unknown>) => {
      const id = `page-${rows.length + 1}`;
      const row = { id, url: `https://www.notion.so/${id}`, properties };
      rows.push(row);
      return row;
    }),
    archivePage: vi.fn(async (id: string) => void archived.push(id)),
  };
  await configure();
  await setCachedSchema(SCHEMA);
  start();
});

describe('ask first', () => {
  it('offers the remembered posting and writes nothing until Save', async () => {
    await visit();
    expect(await call('appliedDetected')).toEqual({
      kind: 'ask',
      company: 'Acme',
      role: 'IT Specialist',
    });
    expect(rows).toHaveLength(0);

    expect((await call('appliedSave')).kind).toBe('saved');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.properties).toMatchObject({
      'Company ': { title: [{ text: { content: 'Acme' } }] },
      'Position/Role': { multi_select: [{ name: 'IT Specialist ' }] },
      Link: { url: GH },
      'Interview Stage ': { status: { name: 'Applied ' } },
      Salary: { number: 70000 },
      Base: { select: { name: 'SUPPORT' } },
    });
    expect((await getTally()).total).toBe(1);
  });

  it('leaves out fields ticked off for the tracker', async () => {
    await configure({
      databases: [{ ...newTrackerDb('ds'), map: AUTHOR_MAP, hidden: ['salary'] }],
    });
    await visit();
    await call('appliedDetected');
    await call('appliedSave');
    expect(rows[0]!.properties).not.toHaveProperty('Salary');
  });

  it('includes unsaved edits from the form and clears the draft after saving', async () => {
    await saveDraft(`${GH}`, { ...EMPTY_FORM, company: 'Acme Labs', link: GH, contact: 'Sam' });
    await visit();
    expect(await call('appliedDetected')).toMatchObject({ company: 'Acme Labs' });
    await call('appliedSave');
    expect(rows[0]!.properties.Contact).toBeDefined();
    expect(await getDrafts()).toEqual({});
  });

  it('needs the posting to have been open in the same tab', async () => {
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
    await visit(GH, JOB, from(GH, 2));
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
    await visit('https://job-boards.greenhouse.io/acme/jobs/999');
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
  });

  it('ignores a confirmation reached with Back, unless the card was already offered', async () => {
    await visit();
    const back = { type: 'appliedDetected', href: DONE, back: true } as const;
    expect(await service.handle(back, from(DONE))).toEqual({ kind: 'none' });
    await call('appliedDetected');
    expect(await service.handle(back, from(DONE))).toMatchObject({ kind: 'ask' });
  });

  it('stays quiet after being dismissed or saved', async () => {
    await visit();
    await call('appliedDetected');
    await call('appliedDismiss');
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
    start();
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
    expect((await call('appliedSave')).kind).toBe('none');
    expect(rows).toHaveLength(0);
  });

  it('says when the job is already logged, under either address', async () => {
    rows.push({
      id: 'old',
      url: '',
      properties: { Link: { url: GH.replace('job-boards', 'boards') } },
    });
    await visit();
    expect(await call('appliedDetected')).toMatchObject({ kind: 'already', date: '2026-12-16' });
    expect((await call('appliedSave')).kind).not.toBe('saved');
    expect(rows).toHaveLength(1);
  });

  it('checks for duplicates again on Save', async () => {
    await visit();
    await call('appliedDetected');
    rows.push({ id: 'form', url: '', properties: { Link: { url: GH } } });
    expect((await call('appliedSave')).kind).toBe('already');
    expect(rows).toHaveLength(1);
  });

  it('two Saves at once write one row', async () => {
    await visit();
    await call('appliedDetected');
    await Promise.all([call('appliedSave'), call('appliedSave')]);
    expect(rows).toHaveLength(1);
  });

  it('keeps the card with the error when Notion fails, and Save works again', async () => {
    await visit();
    await call('appliedDetected');
    notion.createPage.mockRejectedValueOnce(new NotionError('Try again in a moment.', 429, ''));
    expect(await call('appliedSave')).toMatchObject({
      kind: 'ask',
      error: 'Try again in a moment.',
    });
    expect((await call('appliedSave')).kind).toBe('saved');
    expect((await getTally()).total).toBe(1);
  });

  it('does nothing when the card is off', async () => {
    await configure({ appliedCard: false });
    await visit();
    expect(await call('appliedDetected')).toEqual({ kind: 'none' });
  });
});

describe('never a partial row', () => {
  it('offers the form when Company is missing', async () => {
    await silent();
    await visit(GH, { role: 'Analyst', via: [] });
    expect(await call('appliedDetected')).toMatchObject({ kind: 'form', role: 'Analyst' });
    expect((await call('appliedSave')).kind).toBe('form');
    expect(rows).toHaveLength(0);
  });

  it('offers setup when there is no token or tracker', async () => {
    await saveSettings({ notionToken: '' });
    await visit();
    expect(await call('appliedDetected')).toMatchObject({ kind: 'form' });
    await saveSettings({ notionToken: 't', databases: [], activeDb: '' });
    expect(await call('appliedDetected')).toMatchObject({ kind: 'form' });
  });

  it('offers the form when the Link column is gone', async () => {
    const { Link: _gone, ...properties } = SCHEMA.properties;
    service = createAppliedService({
      client: () => notion as unknown as NotionClient,
      loadSchema: async (_n, db) => ({ schema: { ...SCHEMA, properties }, db }),
    });
    await visit();
    expect((await call('appliedDetected')).kind).toBe('form');
  });
});

describe('silent logging', () => {
  it('is off by default', async () => {
    await visit();
    expect((await call('appliedDetected')).kind).toBe('ask');
    expect(rows).toHaveLength(0);
  });

  it('logs after the duplicate check; Undo archives that page and takes back the count', async () => {
    await silent();
    await visit();
    expect((await call('appliedDetected')).kind).toBe('logged');
    expect(rows).toHaveLength(1);
    expect(notion.findByLink.mock.invocationCallOrder[0]).toBeLessThan(
      notion.createPage.mock.invocationCallOrder[0]!,
    );
    expect(await getTally()).toMatchObject({ count: 1, total: 1 });

    expect((await call('appliedUndo')).kind).toBe('undone');
    expect(archived).toEqual(['page-1']);
    expect(await getTally()).toMatchObject({ count: 0, total: 0 });
    // Again, or after a reload: nothing more happens.
    expect((await call('appliedUndo')).kind).toBe('none');
    expect((await call('appliedDetected')).kind).toBe('none');
    expect(archived).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });

  it('logs once for two frames, a reload and a restarted service worker', async () => {
    await silent();
    await visit();
    const views = await Promise.all([call('appliedDetected'), call('appliedDetected')]);
    expect(views.map((v) => v.kind)).toEqual(['logged', 'logged']);
    start();
    expect((await call('appliedDetected')).kind).toBe('logged');
    expect(rows).toHaveLength(1);
    await call('appliedDismiss');
    expect((await call('appliedDetected')).kind).toBe('none');
  });

  it('asks when the service worker stopped halfway through a save', async () => {
    await silent();
    await visit();
    notion.createPage.mockImplementationOnce(() => new Promise(() => {}));
    void call('appliedDetected');
    await vi.waitFor(() => expect(notion.createPage).toHaveBeenCalled());
    start();
    expect((await call('appliedDetected')).kind).toBe('ask');
    expect(rows).toHaveLength(0);
  });

  it('does not log a posting that is already there', async () => {
    await silent();
    rows.push({ id: 'old', url: '', properties: { Link: { url: GH } } });
    await visit();
    expect((await call('appliedDetected')).kind).toBe('already');
    expect(rows).toHaveLength(1);
  });

  it('falls back to the card when the duplicate check fails', async () => {
    await silent();
    await visit();
    notion.findByLink.mockRejectedValueOnce(new Error('Could not reach Notion.'));
    expect(await call('appliedDetected')).toMatchObject({
      kind: 'ask',
      error: expect.stringContaining('Could not reach Notion.'),
    });
    expect(rows).toHaveLength(0);
  });

  it('is only for the sites it is offered on', async () => {
    await configure({ appliedSilent: ['ashby' as never] });
    const ashby = 'https://jobs.ashbyhq.com/acme/ac978161-6f46-4f6b-ad9e-a258e642751c';
    await visit(ashby);
    expect((await call('appliedDetected', ashby)).kind).toBe('ask');
  });

  it('keeps Undo available when archiving fails', async () => {
    await silent();
    await visit();
    await call('appliedDetected');
    notion.archivePage.mockRejectedValueOnce(new Error('Offline'));
    expect(await call('appliedUndo')).toMatchObject({ kind: 'logged', error: expect.any(String) });
    expect((await getTally()).total).toBe(1);
    expect((await call('appliedUndo')).kind).toBe('undone');
  });
});

describe('messages from pages', () => {
  it('refuses a sender on another site, without a tab, or off a posting', async () => {
    const msg = { type: 'appliedDetected', href: DONE } as const;
    await expect(service.handle(msg, from('https://evil.example/'))).rejects.toThrow();
    await expect(service.handle(msg, { url: DONE })).rejects.toThrow();
    await expect(
      service.handle(
        { type: 'appliedDetected', href: 'https://evil.example/x' },
        from('https://evil.example/x'),
      ),
    ).rejects.toThrow();
  });

  it('Save needs an offered card and Undo a silent log', async () => {
    await visit();
    expect((await call('appliedSave')).kind).toBe('none');
    expect((await call('appliedUndo')).kind).toBe('none');
    await call('appliedDetected');
    await call('appliedSave');
    expect((await call('appliedUndo')).kind).toBe('none');
    expect(archived).toEqual([]);
    expect(rows).toHaveLength(1);
  });

  it('Undo ignores a page ID in the message', async () => {
    await silent();
    await visit();
    await call('appliedDetected');
    const msg = { type: 'appliedUndo', href: DONE, pageId: 'someone-else', id: 'x' };
    await service.handle(msg as never, from(DONE));
    expect(archived).toEqual(['page-1']);
  });

  it('another tab cannot save or undo it', async () => {
    await silent();
    await visit();
    await call('appliedDetected');
    expect((await call('appliedUndo', DONE, from(DONE, 9))).kind).toBe('none');
    expect(archived).toEqual([]);
  });
});

describe('embedded and form', () => {
  it('takes Website from the company page around the embed', async () => {
    const embed = 'https://job-boards.greenhouse.io/embed/job_app?for=acme&token=123';
    const sender = from(embed, 1, 5, 'https://www.acme.com/careers?gh_jid=123');
    await visit(embed, JOB, sender);
    await call('appliedDetected', DONE, sender);
    await call('appliedSave', DONE, sender);
    expect(rows[0]!.properties).toMatchObject({
      Link: { url: GH },
      Website: { rich_text: [{ text: { content: 'acme.com' } }] },
    });
  });

  it('gives the form the remembered posting on a confirmation page only', async () => {
    await visit();
    expect(await service.remembered(1, DONE)).toMatchObject({ url: GH, job: { company: 'Acme' } });
    expect(await service.remembered(1, GH)).toBeNull();
    expect(await service.remembered(2, DONE)).toBeNull();
    expect(await service.remembered(1, 'https://example.com')).toBeNull();
  });
});
