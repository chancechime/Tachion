import { browser, type Browser } from 'wxt/browser';
import type { ContactValues } from './contacts';
import { putDraft, removeDraft, type Drafts } from './drafts';
import type { FormValues } from './map';
import { DEFAULT_CLAUDE_MODEL } from './claude';
import { DEFAULT_ORDER, type FieldKey, type FieldMap } from './fields';
import type { NormalizedSchema } from './schema';
import type { TokenKind } from './notion';
import type { AppliedSite } from './applied';
import { bumpTally, normalizeTally, unbumpTally, type Tally } from './counter';
import { today } from './dates';
import { VISUAL_SIZES, type TileSizes } from './tiles';

export type DisplayMode = 'popup' | 'split';
/** Native = Chrome's built-in Split View; window = resize + popup window. Dia accepts the native call but doesn't show the split. */
export type SplitStyle = 'native' | 'window';

/** One Notion database Tachion can log to. */
export interface TrackerDb {
  /** Data source ID (Notion API 2025-09-03). */
  dataSourceId: string;
  title: string;
  /** Field -> exact column name. Empty until the schema is first read, then auto-matched. */
  map: FieldMap;
  /** Order of the fields in the form below the company title. */
  fieldOrder: FieldKey[];
  /** Fields ticked off: kept matched to their column, but not shown in the form or saved. */
  hidden: FieldKey[];
  /** Tile sizes the user chose; a missing field has its default size. */
  sizes: TileSizes;
  defaultStage: string;
  defaultTier: string;
  defaultBase: string;
}

export interface Settings {
  notionToken: string;
  tokenKind: TokenKind;
  /** In the user's order (the form's dropdown follows it). */
  databases: TrackerDb[];
  /** Data source ID of the database the form logs to. */
  activeDb: string;
  /** Data source ID of the contacts (outreach) database; empty when not used. */
  contactsDb: string;
  mode: DisplayMode;
  splitStyle: SplitStyle;
  followUpDays: number;
  /**
   * Where the user is looking: suggested first, and read from postings. US state codes (`TX`),
   * Canadian provinces (`CA-ON`) and countries (`@GB`); see stateName in places.ts.
   */
  states: string[];
  /** Show the floating Tachion circle on job sites. */
  showBubble: boolean;
  /** Offer to save after a detected application ("Applied?" card). */
  appliedCard: boolean;
  /** Sites where a detected application is logged without asking. */
  appliedSilent: AppliedSite[];
  /** Anthropic API key. Stays in this browser; only sent to api.anthropic.com. */
  anthropicKey: string;
  claudeModel: string;
  /** Ask Claude automatically when the form opens (otherwise only on "Fill with Claude"). */
  claudeAuto: boolean;
  /**
   * "Try the visual layout", offered once to people who used Tachion before tiles had visuals.
   * Done after either answer or any change of size, and from the start for new installs.
   */
  layoutOffer: 'pending' | 'done';
}

export const DEFAULT_SETTINGS: Settings = {
  notionToken: '',
  tokenKind: 'connection',
  databases: [],
  activeDb: '',
  contactsDb: '',
  mode: 'popup',
  splitStyle: 'native',
  followUpDays: 7,
  states: [],
  showBubble: true,
  appliedCard: true,
  appliedSilent: [],
  anthropicKey: '',
  claudeModel: DEFAULT_CLAUDE_MODEL,
  claudeAuto: true,
  layoutOffer: 'done',
};

export function newTrackerDb(dataSourceId: string, title = ''): TrackerDb {
  return {
    dataSourceId,
    title,
    map: {},
    fieldOrder: [...DEFAULT_ORDER],
    hidden: [],
    sizes: { ...VISUAL_SIZES },
    defaultStage: '',
    defaultTier: '',
    defaultBase: '',
  };
}

/** Settings saved before several databases existed: one database ID and global defaults. */
interface LegacySettings {
  dataSourceId?: string;
  defaultStage?: string;
  defaultTier?: string;
  defaultBase?: string;
}

/** Turns stored settings (any version) into current ones. Pure; exported for tests. */
export function migrateSettings(stored: Partial<Settings> & LegacySettings): Settings {
  const { dataSourceId, defaultStage, defaultTier, defaultBase, ...rest } = stored;
  const s: Settings = { ...DEFAULT_SETTINGS, ...rest };
  if (!s.databases.length && dataSourceId) {
    s.databases = [
      {
        ...newTrackerDb(dataSourceId),
        sizes: {},
        defaultStage: defaultStage ?? '',
        defaultTier: defaultTier ?? '',
        defaultBase: defaultBase ?? '',
      },
    ];
  }
  // Layouts from before sizes were stored keep the look they had.
  s.databases = s.databases.map((d) => ({
    ...newTrackerDb(d.dataSourceId),
    ...d,
    sizes: d.sizes ?? {},
  }));
  if (!stored.layoutOffer && s.databases.length)
    s.layoutOffer = s.databases.some((d) => Object.keys(d.sizes).length) ? 'done' : 'pending';
  if (!s.databases.some((d) => d.dataSourceId === s.activeDb))
    s.activeDb = s.databases[0]?.dataSourceId ?? '';
  return s;
}

/** The database the form logs to, if any. */
export function activeTracker(s: Settings): TrackerDb | undefined {
  return s.databases.find((d) => d.dataSourceId === s.activeDb) ?? s.databases[0];
}

const SETTINGS_KEY = 'settings';
const SCHEMAS_KEY = 'schemas';
/** Before several databases: one cached schema. Read once as a fallback. */
const LEGACY_SCHEMA_KEY = 'schemaCache';
const LAST_BASE_KEY = 'lastBase';
const SPLIT_KEY = 'splitState';
const NATIVE_SPLIT_KEY = 'nativeSplitState';
const DRAFTS_KEY = 'drafts';
const TALLY_KEY = 'tally';
const CONTACT_DRAFTS_KEY = 'contactDrafts';

export async function getSettings(): Promise<Settings> {
  const got = await browser.storage.local.get(SETTINGS_KEY);
  return migrateSettings((got[SETTINGS_KEY] as Partial<Settings> | undefined) ?? {});
}

export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  return updateSettings((s) => ({ ...s, ...patch }));
}

/**
 * Reads, changes and writes settings as one step. The lock is shared by every Tachion page and
 * the background, so changes made at the same time can't overwrite each other.
 */
export function updateSettings(fn: (s: Settings) => Settings): Promise<Settings> {
  return navigator.locks.request('tachion-settings', async () => {
    const s = migrateSettings(fn(await getSettings()));
    await browser.storage.local.set({ [SETTINGS_KEY]: s });
    return s;
  });
}

/**
 * Back to a fresh install: erases everything Tachion stored except the count of logged
 * applications, which can't be rebuilt. Notion isn't contacted. A window that's split right now
 * keeps its state, so closing the form still restores it.
 */
export function resetTachion(): Promise<void> {
  const clear = async (area: Browser.storage.StorageArea, keep: string[]) => {
    const keys = Object.keys(await area.get(null));
    await area.remove(keys.filter((k) => !keep.includes(k)));
  };
  return navigator.locks.request('tachion-settings', async () => {
    await clear(browser.storage.session, [SPLIT_KEY, NATIVE_SPLIT_KEY]);
    await clear(browser.storage.local, [TALLY_KEY]);
  });
}

/** Changes one database's settings. */
export function updateTracker(id: string, patch: Partial<TrackerDb>): Promise<Settings> {
  return updateSettings((s) => ({
    ...s,
    layoutOffer: patch.sizes ? 'done' : s.layoutOffer,
    databases: s.databases.map((d) => (d.dataSourceId === id ? { ...d, ...patch } : d)),
  }));
}

/** Adds a database (or refreshes its title if already there) and makes it the active one. */
export function addTracker(db: TrackerDb): Promise<Settings> {
  return updateSettings((s) => {
    const existing = s.databases.find((d) => d.dataSourceId === db.dataSourceId);
    const databases = existing
      ? s.databases.map((d) => (d === existing ? { ...d, title: db.title || d.title } : d))
      : [...s.databases, db];
    return { ...s, databases, activeDb: db.dataSourceId };
  });
}

export async function getCachedSchema(dataSourceId: string): Promise<NormalizedSchema | null> {
  if (!dataSourceId) return null;
  const got = await browser.storage.local.get([SCHEMAS_KEY, LEGACY_SCHEMA_KEY]);
  const all = (got[SCHEMAS_KEY] as Record<string, NormalizedSchema> | undefined) ?? {};
  if (all[dataSourceId]) return all[dataSourceId];
  const legacy = got[LEGACY_SCHEMA_KEY] as NormalizedSchema | undefined;
  return legacy?.dataSourceId === dataSourceId ? legacy : null;
}

export async function setCachedSchema(schema: NormalizedSchema): Promise<void> {
  const got = await browser.storage.local.get(SCHEMAS_KEY);
  const all = (got[SCHEMAS_KEY] as Record<string, NormalizedSchema> | undefined) ?? {};
  await browser.storage.local.set({ [SCHEMAS_KEY]: { ...all, [schema.dataSourceId]: schema } });
}

export async function removeCachedSchema(dataSourceId: string): Promise<void> {
  const got = await browser.storage.local.get(SCHEMAS_KEY);
  const { [dataSourceId]: _gone, ...rest } =
    (got[SCHEMAS_KEY] as Record<string, NormalizedSchema> | undefined) ?? {};
  await browser.storage.local.set({ [SCHEMAS_KEY]: rest });
}

/** Last Base used, per database (an older single value applies to every database). */
export async function getLastBase(dataSourceId: string): Promise<string> {
  const got = await browser.storage.local.get(LAST_BASE_KEY);
  const v = got[LAST_BASE_KEY] as Record<string, string> | string | undefined;
  if (typeof v === 'string') return v;
  return v?.[dataSourceId] ?? '';
}

export async function setLastBase(dataSourceId: string, base: string): Promise<void> {
  const got = await browser.storage.local.get(LAST_BASE_KEY);
  const v = got[LAST_BASE_KEY];
  const all = v && typeof v === 'object' ? (v as Record<string, string>) : {};
  await browser.storage.local.set({ [LAST_BASE_KEY]: { ...all, [dataSourceId]: base } });
}

export interface WindowBounds {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  state?: `${Browser.windows.WindowState}`;
}

export interface SplitState {
  browserWindowId: number;
  formWindowId: number;
  original: WindowBounds;
}

/** Split-window bookkeeping lives in session storage: the service worker can be killed at any time. */
export async function getSplitState(): Promise<SplitState | null> {
  const got = await browser.storage.session.get(SPLIT_KEY);
  return (got[SPLIT_KEY] as SplitState | undefined) ?? null;
}

export async function setSplitState(state: SplitState | null): Promise<void> {
  if (state) await browser.storage.session.set({ [SPLIT_KEY]: state });
  else await browser.storage.session.remove(SPLIT_KEY);
}

/** Chrome Split View: the form tab sits beside the job tab in the same window. */
export interface NativeSplitState {
  formTabId: number;
  jobTabId: number;
}

export async function getNativeSplitState(): Promise<NativeSplitState | null> {
  const got = await browser.storage.session.get(NATIVE_SPLIT_KEY);
  return (got[NATIVE_SPLIT_KEY] as NativeSplitState | undefined) ?? null;
}

export async function setNativeSplitState(state: NativeSplitState | null): Promise<void> {
  if (state) await browser.storage.session.set({ [NATIVE_SPLIT_KEY]: state });
  else await browser.storage.session.remove(NATIVE_SPLIT_KEY);
}

/** Unsaved form edits per posting. Session storage: gone when the browser quits. */
export async function getDrafts(): Promise<Drafts> {
  const got = await browser.storage.session.get(DRAFTS_KEY);
  return (got[DRAFTS_KEY] as Drafts | undefined) ?? {};
}

// Serialize read-modify-write so quick successive edits can't overwrite each other.
let draftQueue: Promise<unknown> = Promise.resolve();
function updateDrafts(fn: (d: Drafts) => Drafts): Promise<void> {
  const next = draftQueue.then(async () => {
    await browser.storage.session.set({ [DRAFTS_KEY]: fn(await getDrafts()) });
  });
  draftQueue = next.catch(() => {});
  return next;
}

export function saveDraft(link: string, values: FormValues): Promise<void> {
  return updateDrafts((d) => putDraft(d, link, values, Date.now()));
}

export function deleteDraft(link: string): Promise<void> {
  return updateDrafts((d) => removeDraft(d, link));
}

/** Applications logged today and in all (local storage, this device only). */
export async function getTally(): Promise<Tally> {
  const got = await browser.storage.local.get(TALLY_KEY);
  return normalizeTally(got[TALLY_KEY]);
}

// Serialized like drafts, so two quick saves both count.
let tallyQueue: Promise<unknown> = Promise.resolve();
/** Counts one saved application on today's local date. */
export function recordApplication(): Promise<Tally> {
  return updateTally((t) => bumpTally(t, today()));
}

/** Takes back one application counted on `day`, after Undo. */
export function unrecordApplication(day: string): Promise<Tally> {
  return updateTally((t) => unbumpTally(t, day));
}

function updateTally(fn: (t: Tally) => Tally): Promise<Tally> {
  const next = tallyQueue.then(async () => {
    const t = fn(await getTally());
    await browser.storage.local.set({ [TALLY_KEY]: t });
    return t;
  });
  tallyQueue = next.catch(() => {});
  return next;
}

type ContactDrafts = Record<string, ContactValues>;

async function contactDrafts(): Promise<ContactDrafts> {
  const got = await browser.storage.session.get(CONTACT_DRAFTS_KEY);
  return (got[CONTACT_DRAFTS_KEY] as ContactDrafts | undefined) ?? {};
}

function updateContactDrafts(fn: (d: ContactDrafts) => ContactDrafts): Promise<void> {
  const next = draftQueue.then(async () => {
    await browser.storage.session.set({ [CONTACT_DRAFTS_KEY]: fn(await contactDrafts()) });
  });
  draftQueue = next.catch(() => {});
  return next;
}

/** An unsaved contact, per job row. Session storage: gone when the browser quits. */
export async function getContactDraft(jobId: string): Promise<ContactValues | null> {
  return (await contactDrafts())[jobId] ?? null;
}

export function saveContactDraft(jobId: string, values: ContactValues): Promise<void> {
  return updateContactDrafts((d) => ({ ...d, [jobId]: values }));
}

export function deleteContactDraft(jobId: string): Promise<void> {
  return updateContactDrafts(({ [jobId]: _gone, ...rest }) => rest);
}
