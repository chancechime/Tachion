import { browser, type Browser } from 'wxt/browser';
import { isAppliedRequest } from '@/lib/applied';
import { createAppliedService } from '@/lib/applied-service';
import { callClaude, checkClaudeKey, ClaudeError } from '@/lib/claude';
import { toContactProperties, validateContact } from '@/lib/contacts';
import type { ExtractedJob } from '@/lib/extract';
import { stageProperties, toNotionProperties, validateForm } from '@/lib/map';
import type { ExtractResult, Request, Response } from '@/lib/messages';
import { placeLookup } from '@/lib/places';
import { createNotionClient, NotionError } from '@/lib/notion';
import { fieldOptions, locationOptions, resolveMap, shownMap } from '@/lib/fields';
import { matchOption, type NormalizedSchema } from '@/lib/schema';
import {
  CONTACTS_TITLE,
  contactsProperties,
  DEFAULT_STAGE,
  TRACKER_PROPERTIES,
} from '@/lib/template';
import { computeSplitBounds, pickDisplay, type Rect } from '@/lib/split';
import {
  activeTracker,
  addTracker,
  getCachedSchema,
  getSettings,
  newTrackerDb,
  recordApplication,
  saveSettings,
  updateTracker,
  getNativeSplitState,
  getSplitState,
  setCachedSchema,
  setNativeSplitState,
  setSplitState,
  type DisplayMode,
  type SplitState,
  type TrackerDb,
} from '@/lib/storage';

const FORM_PATH = 'form.html';

/** "Notice when you've applied": the only messages web pages' content scripts may send. */
const applied = createAppliedService({ client, loadSchema });

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener((details) => {
    void applyMode();
    // First install: walk through setup (token, database, fields) in a tab.
    if (details.reason === 'install') {
      void getSettings().then((s) => {
        if (!s.notionToken)
          void browser.tabs.create({ url: browser.runtime.getURL('/setup.html') });
      });
    }
  });
  browser.runtime.onStartup.addListener(() => void applyMode());
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) void applyMode();
  });
  void applyMode();

  browser.action.onClicked.addListener((tab) => void openSplit(tab));

  browser.windows.onRemoved.addListener((windowId) => {
    void (async () => {
      const split = await getSplitState();
      if (!split) return;
      if (windowId === split.formWindowId) await restoreSplit();
      else if (windowId === split.browserWindowId) await setSplitState(null);
    })();
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void getNativeSplitState().then((native) => {
      if (native && (native.formTabId === tabId || native.jobTabId === tabId))
        return setNativeSplitState(null);
    });
  });

  browser.runtime.onMessage.addListener((msg: Request, sender, sendResponse) => {
    // Messages for content scripts (e.g. tachion:extract) are not ours to answer.
    if (typeof msg?.type !== 'string' || msg.type.startsWith('tachion:')) return false;
    handle(msg, sender).then(sendResponse, (err: unknown) =>
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        status: err instanceof NotionError || err instanceof ClaudeError ? err.status : undefined,
      } satisfies Response<Request['type']>),
    );
    return true; // async response
  });
});

async function applyMode(mode?: DisplayMode): Promise<void> {
  const m = mode ?? (await getSettings()).mode;
  // Empty popup makes action.onClicked fire (icon or keyboard shortcut), which opens the split.
  await browser.action.setPopup({ popup: m === 'split' ? '' : FORM_PATH });
}

function client(token: string) {
  return createNotionClient({ token });
}

async function withToken() {
  const settings = await getSettings();
  if (!settings.notionToken) throw new Error('Add your Notion token first (Tachion setup).');
  return { notion: client(settings.notionToken), settings };
}

/** The database a message is about (its ID, else the active one) and a client for it. */
async function target(dataSourceId?: string) {
  const { notion, settings } = await withToken();
  const db = dataSourceId
    ? settings.databases.find((d) => d.dataSourceId === dataSourceId)
    : activeTracker(settings);
  if (!db) throw new Error('Choose a Notion database in Tachion’s options.');
  return { notion, settings, db };
}

async function contactsTarget() {
  const { notion, settings } = await withToken();
  if (!settings.contactsDb) throw new Error('Choose a contacts database in Tachion’s options.');
  return { notion, contactsDb: settings.contactsDb };
}

/**
 * Reads a database's schema, caches it, and matches its fields the first time (stored map
 * empty). Returns the database as stored afterwards.
 */
async function loadSchema(
  notion: ReturnType<typeof client>,
  db: TrackerDb,
): Promise<{ schema: NormalizedSchema; db: TrackerDb }> {
  const schema = await notion.getSchema(db.dataSourceId);
  await setCachedSchema(schema);
  const patch: Partial<TrackerDb> = {};
  if (schema.title && schema.title !== db.title) patch.title = schema.title;
  if (!Object.keys(db.map).length) {
    patch.map = resolveMap(undefined, schema);
    // A tracker Tachion created (or any with an "Applied" stage) starts there.
    if (!db.defaultStage) {
      const stage = matchOption(fieldOptions(schema, patch.map, 'stage'), DEFAULT_STAGE);
      if (stage) patch.defaultStage = stage;
    }
  }
  if (!Object.keys(patch).length) return { schema, db };
  await updateTracker(db.dataSourceId, patch);
  return { schema, db: { ...db, ...patch } };
}

async function handle(
  msg: Request,
  sender: Browser.runtime.MessageSender,
): Promise<Response<Request['type']>> {
  if (isAppliedRequest(msg)) return { ok: true, data: await applied.handle(msg, sender) };
  // Everything else comes from Tachion's own pages (the panel's iframe included).
  if (!sender.url?.startsWith(browser.runtime.getURL('/'))) throw new Error('Not allowed.');
  switch (msg.type) {
    case 'getSchema': {
      const { notion, db } = await target(msg.dataSourceId);
      return { ok: true, data: (await loadSchema(notion, db)).schema };
    }
    case 'extract':
      return { ok: true, data: await extract(msg.tabId) };
    case 'findByLink': {
      const { notion, db } = await target(msg.dataSourceId);
      const map = resolveMap(db.map, await getCachedSchema(db.dataSourceId));
      return { ok: true, data: await notion.findByLink(db.dataSourceId, msg.links, map) };
    }
    case 'create': {
      const problem = validateForm(msg.values);
      if (problem) throw new Error(problem);
      const { notion, db } = await target(msg.dataSourceId);
      const schema =
        (await getCachedSchema(db.dataSourceId)) ?? (await loadSchema(notion, db)).schema;
      const map = shownMap(resolveMap(db.map, schema), db.hidden);
      if (!map.company || !map.link)
        throw new Error('Match Company and Link to columns in Tachion’s options first.');
      const page = await notion.createPage(
        db.dataSourceId,
        toNotionProperties(msg.values, map, schema),
      );
      // The daily count is a nicety: a storage hiccup must not turn a saved page into an error.
      await recordApplication().catch(() => {});
      return { ok: true, data: page };
    }
    case 'updateStage': {
      const { notion, db: stored } = await target(msg.dataSourceId);
      // A fresh read, so the options checked are the ones Notion has now.
      const { schema, db } = await loadSchema(notion, stored);
      const map = shownMap(resolveMap(db.map, schema), db.hidden);
      await notion.updatePage(msg.pageId, stageProperties(msg.stage, map, schema));
      return { ok: true, data: null };
    }
    case 'verifyToken': {
      const info = await client(msg.token).me();
      await saveSettings({ notionToken: msg.token, tokenKind: info.kind });
      return { ok: true, data: info };
    }
    case 'verifyClaudeKey': {
      await checkClaudeKey(msg.key);
      // Saved only once Anthropic accepts it.
      await saveSettings({ anthropicKey: msg.key });
      return { ok: true, data: true };
    }
    case 'listDatabases': {
      const { notion } = await withToken();
      return { ok: true, data: await notion.search('data_source') };
    }
    case 'listPages': {
      const { notion } = await withToken();
      return { ok: true, data: await notion.search('page') };
    }
    case 'addDatabase': {
      const { notion } = await withToken();
      // A database picked from the search list is already a data source ID.
      const id = msg.dataSourceId ?? (await notion.resolveDataSource(msg.input ?? ''));
      return { ok: true, data: await addAndLoad(notion, id) };
    }
    case 'createTracker': {
      const { notion } = await withToken();
      const title = msg.title.trim() || 'Job Applications';
      const id = await notion.createDatabase(msg.parentPageId, title, TRACKER_PROPERTIES);
      return { ok: true, data: await addAndLoad(notion, id, title) };
    }
    case 'createContactsDb': {
      const { notion, db } = await target();
      // Its columns now, so the link doesn't clash with one of them.
      const tracker = await notion.getSchema(db.dataSourceId);
      const id = await notion.createDatabase(
        msg.parentPageId,
        CONTACTS_TITLE,
        contactsProperties(db.dataSourceId, Object.keys(tracker.properties)),
      );
      // It exists from here on: use it even if reading it back fails.
      await saveSettings({ contactsDb: id });
      await notion.getSchema(id).then(setCachedSchema, () => {});
      return { ok: true, data: null };
    }
    case 'addPlaces': {
      const { notion, db } = await target(msg.dataSourceId);
      const map = resolveMap(db.map, await getCachedSchema(db.dataSourceId));
      if (!map.city) throw new Error('Match City to a column in Tachion’s options first.');
      const column = map.city;
      // One at a time: each update sends the whole list, so two at once could drop options.
      const schema = await navigator.locks.request('tachion-options', () =>
        notion.addOptions(db.dataSourceId, column, msg.places, placeLookup),
      );
      await setCachedSchema(schema);
      return { ok: true, data: schema };
    }
    case 'setActiveDb':
      await saveSettings({ activeDb: msg.dataSourceId });
      return { ok: true, data: null };
    case 'setContactsDb': {
      if (!msg.dataSourceId) {
        await saveSettings({ contactsDb: '' });
        return { ok: true, data: null };
      }
      const { notion } = await withToken();
      const schema = await notion.getSchema(msg.dataSourceId);
      await setCachedSchema(schema);
      await saveSettings({ contactsDb: msg.dataSourceId });
      return { ok: true, data: schema };
    }
    case 'getContactsSchema': {
      const { notion, contactsDb } = await contactsTarget();
      const schema = await notion.getSchema(contactsDb);
      await setCachedSchema(schema);
      return { ok: true, data: schema };
    }
    case 'createContact': {
      const problem = validateContact(msg.values);
      if (problem) throw new Error(problem);
      const { notion, contactsDb } = await contactsTarget();
      const schema = await notion.getSchema(contactsDb);
      const page = await notion.createPage(
        contactsDb,
        toContactProperties(msg.values, schema, msg.trackerId, msg.applicationId),
      );
      return { ok: true, data: page };
    }
    case 'restoreSplit':
      await restoreSplit();
      return { ok: true, data: null };
    case 'senderTab':
      return { ok: true, data: sender.tab?.id ?? null };
    case 'claude':
      return { ok: true, data: await askClaude(msg.tabId) };
  }
}

/** Adds the database (active from now on), reads its schema and matches its fields. */
async function addAndLoad(
  notion: ReturnType<typeof client>,
  dataSourceId: string,
  title = '',
): Promise<TrackerDb> {
  const settings = await addTracker(newTrackerDb(dataSourceId, title));
  const db = settings.databases.find((d) => d.dataSourceId === dataSourceId)!;
  return (await loadSchema(notion, db)).db;
}

/** Reads the posting's text and asks Claude for the fields. Nothing is saved here. */
async function askClaude(tabId: number) {
  const [settings, tab] = await Promise.all([getSettings(), browser.tabs.get(tabId)]);
  const db = activeTracker(settings);
  const schema = db ? await getCachedSchema(db.dataSourceId) : null;
  const map = shownMap(resolveMap(db?.map, schema), db?.hidden);
  const url = tab.url ?? '';
  if (!/^https?:/.test(url)) throw new ClaudeError('Claude can only read web pages.');
  // A confirmation page has the person's details on it, not the job's.
  if (await applied.remembered(tabId, url))
    throw new ClaudeError('This page no longer shows the posting, so Claude can’t read it.');
  const pageText = await readPageText(tabId);
  return callClaude(
    {
      url,
      pageText,
      roleOptions: fieldOptions(schema, map, 'role'),
      cityOptions: locationOptions(schema, map).cities,
      baseOptions: fieldOptions(schema, map, 'base'),
    },
    { apiKey: settings.anthropicKey, model: settings.claudeModel },
  );
}

/** What the circle's script answers from inside an iframe that embeds a posting. */
interface Embedded {
  url: string;
  job: ExtractedJob | null;
  text: string;
}

/**
 * A posting from a job site embedded in this tab (e.g. an Ashby or Greenhouse iframe on a
 * company careers page). Only frames holding a single posting answer.
 */
async function findEmbedded(tabId: number): Promise<Embedded | null> {
  const res = (await browser.tabs
    .sendMessage(tabId, { type: 'tachion:embedded' })
    .catch(() => undefined)) as Embedded | undefined;
  return res && typeof res.url === 'string' && /^https?:/.test(res.url) ? res : null;
}

/** The top frame's answer from the circle's script, when the tab is a job site. */
function askTopFrame<T>(tabId: number, type: string): Promise<T | undefined> {
  return (browser.tabs.sendMessage(tabId, { type }, { frameId: 0 }) as Promise<T>).catch(
    () => undefined,
  );
}

async function readPageText(tabId: number): Promise<string> {
  // Job sites: the circle's content script is already there.
  const fromBubble = await askTopFrame<string>(tabId, 'tachion:text');
  if (typeof fromBubble === 'string' && fromBubble.trim()) return fromBubble;
  // Company page with an embedded posting: read the posting, not the page around it.
  const embedded = await findEmbedded(tabId);
  if (embedded?.text.trim()) return embedded.text;
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      func: () => document.body?.innerText ?? '',
    });
    return typeof res?.result === 'string' ? res.result : '';
  } catch {
    throw new ClaudeError(
      'Tachion can’t read this page. Open the form from the job tab and try again.',
    );
  }
}

async function extract(tabId: number): Promise<ExtractResult> {
  const result = await extractPage(tabId);
  // A confirmation page no longer shows the job: use what was read on the posting.
  const before = await applied.remembered(tabId, result.url);
  return before ? { ...before, remembered: true } : result;
}

async function extractPage(tabId: number): Promise<ExtractResult> {
  const tab = await browser.tabs.get(tabId);
  const url = tab.url ?? '';
  if (!/^https?:/.test(url)) return { url, job: null };
  // On job sites the circle's content script is already there and answers directly.
  const fromBubble = await askTopFrame<ExtractedJob>(tabId, 'tachion:extract');
  if (fromBubble && Array.isArray(fromBubble.via)) return { url, job: fromBubble };

  const [embedded, fromPage] = await Promise.all([findEmbedded(tabId), readTopFrame(tabId)]);
  // An embedded posting wins: its URL becomes the Link, the page around it gives the
  // Website, and the page fills anything the posting itself doesn't say.
  if (embedded) {
    return { url: embedded.url, pageUrl: url, job: mergeJobs(embedded.job, fromPage) };
  }
  return { url, job: fromPage };
}

/** Runs the extractor in the top frame (needs activeTab, i.e. the toolbar icon). */
async function readTopFrame(tabId: number): Promise<ExtractedJob | null> {
  try {
    const [res] = await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/content.js'],
    });
    return (res?.result as ExtractedJob | undefined) ?? null;
  } catch {
    // No access (e.g. Chrome Web Store, PDF viewer, or a company page opened from the
    // embed's circle): fall back to what we have.
    return null;
  }
}

/** Fields from `first`, gaps filled from `second`. The company domain comes from the page. */
function mergeJobs(first: ExtractedJob | null, second: ExtractedJob | null): ExtractedJob | null {
  if (!first || !second) return first ?? second;
  return {
    ...second,
    ...Object.fromEntries(Object.entries(first).filter(([, v]) => v !== undefined && v !== '')),
    website: second.website ?? first.website,
    via: [...new Set([...first.via, ...second.via])],
  };
}

async function openSplit(tab: Browser.tabs.Tab): Promise<void> {
  if (tab.id === undefined || tab.windowId === undefined) return;
  const formUrl = (extra = '') =>
    browser.runtime.getURL(`/${FORM_PATH}?mode=split&tabId=${tab.id}${extra}` as '/form.html');

  // Prefer Chrome's own Split View: the form opens as a tab beside the posting (always 50/50).
  // Dia accepts tabs.create({ splitWithTabId }) but doesn't render the split, so the user can force the window split.
  const { splitStyle } = await getSettings();
  if (splitStyle !== 'window' && (await openNativeSplit(tab))) return;

  // Fallback: resize the window and open the form in a popup window beside it.
  // Already open: point the existing form at this tab and focus it.
  const existing = await getSplitState();
  if (existing) {
    const formWin = await browser.windows
      .get(existing.formWindowId, { populate: true })
      .catch(() => null);
    const formTab = formWin?.tabs?.[0];
    if (formWin && formTab?.id !== undefined) {
      await browser.tabs.update(formTab.id, { url: formUrl() });
      await browser.windows.update(formWin.id!, { focused: true });
      return;
    }
    await setSplitState(null);
  }

  const win = await browser.windows.get(tab.windowId);
  const workArea = await workAreaFor(win);
  if (!workArea) return;
  const { left, right } = computeSplitBounds(workArea);

  if (win.state === 'fullscreen') {
    // Resizing does not work in macOS fullscreen; open the form without touching the window.
    await browser.windows.create({ type: 'popup', url: formUrl('&fullscreen=1'), ...right });
    return;
  }

  const original: SplitState['original'] = {
    left: win.left,
    top: win.top,
    width: win.width,
    height: win.height,
    state: win.state === 'maximized' ? 'maximized' : 'normal',
  };
  if (win.state === 'maximized' || win.state === 'minimized')
    await browser.windows.update(win.id!, { state: 'normal' });
  await browser.windows.update(win.id!, { ...left, state: 'normal' });
  const formWin = await browser.windows.create({ type: 'popup', url: formUrl(), ...right });
  if (formWin?.id === undefined) return;
  await setSplitState({ browserWindowId: win.id!, formWindowId: formWin.id, original });
}

/** The usable area of the display `win` is on. */
async function workAreaFor(win: Browser.windows.Window): Promise<Rect | undefined> {
  if (import.meta.env.FIREFOX) {
    // Firefox has no system.display, but its background is a page and can read the main screen.
    return { left: 0, top: 0, width: screen.availWidth, height: screen.availHeight };
  }
  return pickDisplay(await browser.system.display.getInfo(), win)?.workArea;
}

/**
 * Feature-detects Chrome's Split View API (announced for Chrome 155; the exact first stable
 * release is unconfirmed, so never gate on a version). Dia, Edge and older Chrome may lack it.
 */
function supportsNativeSplit(): boolean {
  return typeof browser.tabs.createSplit === 'function';
}

async function openNativeSplit(tab: Browser.tabs.Tab): Promise<boolean> {
  if (!supportsNativeSplit() || tab.id === undefined) return false;

  // Clicking the icon while the form tab itself is focused: nothing to do.
  const previous = await getNativeSplitState();
  if (previous?.formTabId === tab.id) return true;

  // A tab already in a split view can't join another one; use the window fallback.
  if (tab.splitViewId !== undefined && tab.splitViewId !== -1 /* SPLIT_VIEW_ID_NONE */) {
    return false;
  }

  // One form at a time: close the previous form tab (its split dissolves with it).
  if (previous) {
    await setNativeSplitState(null);
    await browser.tabs.remove(previous.formTabId).catch(() => {});
  }

  try {
    const formTab = await browser.tabs.create({
      url: browser.runtime.getURL(
        `/${FORM_PATH}?mode=split&native=1&tabId=${tab.id}` as '/form.html',
      ),
      splitWithTabId: tab.id,
      active: true,
    });
    if (formTab.id === undefined) return false;
    await setNativeSplitState({ formTabId: formTab.id, jobTabId: tab.id });
    return true;
  } catch {
    // splitWithTabId gives the new tab the job tab's pinned/group state, so a failure here means
    // something else (e.g. a browser that has createSplit but rejects the call): use the window split.
    return false;
  }
}

async function restoreSplit(): Promise<void> {
  const split = await getSplitState();
  if (!split) return;
  await setSplitState(null);
  const { state, ...bounds } = split.original;
  try {
    if (state === 'maximized') await browser.windows.update(split.browserWindowId, { state });
    else await browser.windows.update(split.browserWindowId, { ...bounds, state: 'normal' });
  } catch {
    // Browser window was closed in the meantime.
  }
}
