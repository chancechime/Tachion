import { browser } from 'wxt/browser';
import {
  appliedPageOf,
  cleanJob,
  findVisit,
  linkVariants,
  postingLink,
  putVisit,
  SILENT_SITES,
  type AppliedPage,
  type AppliedRequest,
  type AppliedView,
  type Visit,
} from './applied';
import { today } from './dates';
import { findDraft } from './drafts';
import { resolveMap, shownMap, type FieldMap } from './fields';
import { toNotionProperties, validateForm, type FormValues } from './map';
import type { ExtractResult } from './messages';
import type { CreatedPage, NotionClient } from './notion';
import type { CityList } from './places';
import { buildInitialValues, reconcile } from './prefill';
import type { NormalizedSchema } from './schema';
import {
  activeTracker,
  deleteDraft,
  getCachedSchema,
  getDrafts,
  getLastBase,
  getSettings,
  recordApplication,
  setLastBase,
  unrecordApplication,
  type Settings,
  type TrackerDb,
} from './storage';
import { normalizeLink } from './url';

/**
 * Background side of "Notice when you've applied". The content script reports pages; what is
 * written or undone is decided here from what was remembered, never from the message.
 */

/** What has happened with one posting since its confirmation was seen. */
type Outcome =
  /** The card was offered. */
  | { state: 'asked' }
  | { state: 'already'; page: CreatedPage }
  /** Being written. Still there after a restart: Notion may or may not have the row. */
  | { state: 'saving' }
  | {
      state: 'logged';
      page: CreatedPage;
      silent: boolean;
      tabId: number;
      company: string;
      role: string;
      /** Local date it was counted on; '' when the count failed. */
      day: string;
    }
  /** Dismissed or undone: nothing more to show for this posting. */
  | { state: 'quiet' };

interface State {
  visits: Visit[];
  outcomes: Record<string, Outcome>;
}

const KEY = 'applied';

async function readState(): Promise<State> {
  const got = await browser.storage.session.get(KEY);
  return (got[KEY] as State | undefined) ?? { visits: [], outcomes: {} };
}

export interface AppliedSender {
  url?: string;
  frameId?: number;
  tab?: { id?: number; url?: string };
}

interface Deps {
  client(token: string): NotionClient;
  loadSchema(
    notion: NotionClient,
    db: TrackerDb,
  ): Promise<{ schema: NormalizedSchema; db: TrackerDb }>;
}

/** A row ready to be written. */
interface Entry {
  notion: NotionClient;
  db: TrackerDb;
  map: FieldMap;
  values: FormValues;
  properties: Record<string, unknown>;
}

const NONE: AppliedView = { kind: 'none' };
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const nameOf = (v: Pick<FormValues, 'company' | 'roles'>) => ({
  company: v.company.trim(),
  role: v.roles[0]?.trim() ?? '',
});

/** The posting a message is about: it must come from a tab showing that very site. */
function pageOf(href: string, sender: AppliedSender): { page: AppliedPage; tabId: number } {
  const page = typeof href === 'string' ? appliedPageOf(href) : null;
  const tabId = sender.tab?.id;
  if (!page || tabId === undefined || !sender.url) throw new Error('Not a job posting.');
  if (new URL(sender.url).origin !== new URL(href).origin) throw new Error('Not a job posting.');
  return { page, tabId };
}

export function createAppliedService(deps: Deps) {
  // One change to the stored state at a time.
  let writes: Promise<unknown> = Promise.resolve();
  function update(fn: (s: State) => State): Promise<void> {
    const next = writes.then(async () => {
      await browser.storage.session.set({ [KEY]: fn(await readState()) });
    });
    writes = next.catch(() => {});
    return next;
  }
  const setOutcome = (key: string, outcome: Outcome) =>
    update((s) => ({ ...s, outcomes: { ...s.outcomes, [key]: outcome } }));

  // One step at a time per posting, so two frames can't both write it.
  const chains = new Map<string, Promise<unknown>>();
  function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const next = (chains.get(key) ?? Promise.resolve()).then(fn);
    chains.set(
      key,
      next.catch(() => {}),
    );
    return next;
  }

  async function lookUp(tabId: number, key: string) {
    const { visits, outcomes } = await readState();
    return { visit: findVisit(visits, tabId, key, Date.now()), outcome: outcomes[key] };
  }

  /** The row the form would write for this posting, or the view that says why it can't be. */
  async function prepare(
    visit: Visit,
    settings: Settings,
  ): Promise<{ entry: Entry } | { view: AppliedView }> {
    const stop = (values: Pick<FormValues, 'company' | 'roles'>, reason: string) => ({
      view: { kind: 'form', ...nameOf(values), reason } as const,
    });
    const seen = {
      company: visit.job.company ?? '',
      roles: visit.job.role ? [visit.job.role] : [],
    };
    const active = activeTracker(settings);
    if (!settings.notionToken || !active) return stop(seen, 'Finish setting up Tachion to log it.');

    const notion = deps.client(settings.notionToken);
    const { schema, db } = await deps.loadSchema(notion, active).catch(async (err: unknown) => {
      const cached = await getCachedSchema(active.dataSourceId);
      if (!cached) throw err;
      return { schema: cached, db: active };
    });
    const allColumns = resolveMap(db.map, schema);
    const map = shownMap(allColumns, db.hidden);
    // The same bundled list the form uses, so cities come out the same.
    const cityList = await import('./data/us-cities.json').then(
      (m) => m.default as unknown as CityList,
      () => undefined,
    );
    const initial = buildInitialValues({
      url: visit.url,
      pageUrl: visit.pageUrl,
      job: visit.job,
      settings: {
        followUpDays: settings.followUpDays,
        defaultStage: db.defaultStage,
        defaultTier: db.defaultTier,
        defaultBase: db.defaultBase,
      },
      schema,
      map: allColumns,
      lastBase: await getLastBase(db.dataSourceId),
      cityList,
      today: today(),
    });
    const drafts = await getDrafts();
    const draft = linkVariants(initial.link)
      .map((l) => findDraft(drafts, l, Date.now()))
      .find(Boolean);
    const values = draft
      ? { ...reconcile(draft.values, schema, allColumns), link: initial.link }
      : initial;

    if (!values.company.trim())
      return stop(values, 'Tachion couldn’t read the company. Add it in the form.');
    const problem = validateForm(values);
    if (problem) return stop(values, problem);
    const { company, link } = map;
    if (!company || !link || !schema.properties[company] || !schema.properties[link])
      return stop(values, 'Match Company and Link to columns in Tachion’s options first.');
    return {
      entry: { notion, db, map, values, properties: toNotionProperties(values, map, schema) },
    };
  }

  /** Duplicate check over every address the posting may have been logged under. */
  function findExisting({ notion, db, map, values }: Entry, visit: Visit) {
    const page = visit.pageUrl ? [visit.pageUrl, normalizeLink(visit.pageUrl)] : [];
    return notion.findByLink(
      db.dataSourceId,
      [...new Set([...linkVariants(values.link), ...page])],
      map,
    );
  }

  /** Checks for a duplicate, then writes the row once. */
  async function write(visit: Visit, entry: Entry, silent: boolean): Promise<AppliedView> {
    const { notion, db, values, properties } = entry;
    const name = nameOf(values);
    try {
      const existing = await findExisting(entry, visit);
      if (existing) {
        await setOutcome(visit.key, { state: 'already', page: existing });
        return { kind: 'already', ...name, date: existing.dateApplied };
      }
      await setOutcome(visit.key, { state: 'saving' });
      const page = await notion.createPage(db.dataSourceId, properties);
      // The row exists from here on: a storage hiccup must not look like a failed save.
      const day = today();
      const counted = await recordApplication().then(
        () => true,
        () => false,
      );
      await setOutcome(visit.key, {
        state: 'logged',
        page: { id: page.id, url: page.url },
        silent,
        tabId: visit.tabId,
        ...name,
        day: counted ? day : '',
      }).catch(() => {});
      if (values.base) await setLastBase(db.dataSourceId, values.base).catch(() => {});
      for (const l of linkVariants(values.link)) await deleteDraft(l).catch(() => {});
      return { kind: silent ? 'logged' : 'saved', ...name };
    } catch (err) {
      await setOutcome(visit.key, { state: 'asked' });
      const error = silent ? `Not logged yet: ${message(err)}` : message(err);
      return { kind: 'ask', ...name, error };
    }
  }

  async function detected(page: AppliedPage, tabId: number, back: boolean): Promise<AppliedView> {
    const { visit, outcome } = await lookUp(tabId, page.key);
    if (outcome?.state === 'quiet') return NONE;
    if (outcome?.state === 'logged') {
      // After a reload the notice is still useful, for Undo.
      if (!outcome.silent || outcome.tabId !== tabId) return NONE;
      return { kind: 'logged', company: outcome.company, role: outcome.role };
    }
    if (!visit || (back && !outcome)) return NONE;
    const settings = await getSettings();
    const silent =
      settings.appliedSilent.includes(page.site) && SILENT_SITES.some((s) => s.site === page.site);
    if (!settings.appliedCard && !silent) return NONE;

    let ready: Awaited<ReturnType<typeof prepare>>;
    try {
      ready = await prepare(visit, settings);
    } catch (err) {
      await setOutcome(page.key, { state: 'asked' });
      const job = visit.job;
      return { kind: 'ask', company: job.company ?? '', role: job.role ?? '', error: message(err) };
    }
    if ('view' in ready) {
      await setOutcome(page.key, { state: 'asked' });
      return ready.view;
    }
    // Any earlier outcome (offered, or a save cut off halfway) means asking from now on.
    if (silent && !outcome) return write(visit, ready.entry, true);

    const existing = await findExisting(ready.entry, visit).catch(() => null);
    const name = nameOf(ready.entry.values);
    if (existing) {
      await setOutcome(page.key, { state: 'already', page: existing });
      return { kind: 'already', ...name, date: existing.dateApplied };
    }
    await setOutcome(page.key, { state: 'asked' });
    return { kind: 'ask', ...name };
  }

  async function save(page: AppliedPage, tabId: number): Promise<AppliedView> {
    const { visit, outcome } = await lookUp(tabId, page.key);
    if (!visit || outcome?.state !== 'asked') return NONE;
    try {
      const ready = await prepare(visit, await getSettings());
      return 'view' in ready ? ready.view : await write(visit, ready.entry, false);
    } catch (err) {
      const job = visit.job;
      return { kind: 'ask', company: job.company ?? '', role: job.role ?? '', error: message(err) };
    }
  }

  /** Archives the page a silent log made in this tab, and takes back its count. */
  async function undo(page: AppliedPage, tabId: number): Promise<AppliedView> {
    const { outcome } = await lookUp(tabId, page.key);
    if (outcome?.state !== 'logged' || !outcome.silent || outcome.tabId !== tabId) return NONE;
    const name = { company: outcome.company, role: outcome.role };
    try {
      const { notionToken } = await getSettings();
      await deps.client(notionToken).archivePage(outcome.page.id);
    } catch (err) {
      return { kind: 'logged', ...name, error: `Couldn’t undo: ${message(err)}` };
    }
    await setOutcome(page.key, { state: 'quiet' });
    if (outcome.day) await unrecordApplication(outcome.day).catch(() => {});
    return { kind: 'undone', ...name };
  }

  return {
    async handle(msg: AppliedRequest, sender: AppliedSender): Promise<AppliedView | null> {
      const { page, tabId } = pageOf(msg.href, sender);
      switch (msg.type) {
        case 'appliedVisit': {
          if (page.stage === 'confirmation') return null;
          const { appliedCard, appliedSilent } = await getSettings();
          if (!appliedCard && !appliedSilent.length) return null;
          const at = Date.now();
          const pageUrl = sender.frameId ? sender.tab?.url : undefined;
          const visit: Visit = {
            tabId,
            key: page.key,
            url: postingLink(msg.href),
            ...(pageUrl && /^https?:/.test(pageUrl) ? { pageUrl } : {}),
            stage: page.stage,
            job: cleanJob(msg.job),
            at,
          };
          await update((s) => ({ ...s, visits: putVisit(s.visits, visit, at) }));
          return null;
        }
        case 'appliedDetected':
          return locked(page.key, () => detected(page, tabId, msg.back === true));
        case 'appliedSave':
          return locked(page.key, () => save(page, tabId));
        case 'appliedUndo':
          return locked(page.key, () => undo(page, tabId));
        case 'appliedDismiss':
          await locked(page.key, async () => {
            if ((await lookUp(tabId, page.key)).outcome)
              await setOutcome(page.key, { state: 'quiet' });
          });
          return null;
        case 'appliedOpen': {
          const { outcome } = await lookUp(tabId, page.key);
          const url = outcome && 'page' in outcome ? outcome.page.url : '';
          if (/^https:\/\//.test(url)) await browser.tabs.create({ url });
          return null;
        }
      }
    },

    /**
     * For the form: the posting behind a confirmation page, which no longer shows the job.
     * Null everywhere else.
     */
    async remembered(tabId: number, href: string): Promise<ExtractResult | null> {
      const page = appliedPageOf(href);
      if (!page) return null;
      const { visit, outcome } = await lookUp(tabId, page.key);
      if (!visit || (page.stage !== 'confirmation' && outcome?.state !== 'asked')) return null;
      return { url: visit.url, pageUrl: visit.pageUrl, job: visit.job };
    },
  };
}
