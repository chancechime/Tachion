import { browser } from 'wxt/browser';
import type { AppliedRequest, AppliedResponses } from './applied';
import type { ClaudeSuggestion } from './claude';
import type { ContactValues } from './contacts';
import type { ExtractedJob } from './extract';
import type { FormValues } from './map';
import type { CreatedPage, ExistingRow, NotionItem, TokenInfo } from './notion';
import type { NormalizedSchema } from './schema';
import type { TrackerDb } from './storage';

/** `dataSourceId` defaults to the active database. */
export type Request =
  | { type: 'getSchema'; dataSourceId?: string }
  | { type: 'extract'; tabId: number }
  | { type: 'findByLink'; links: string[]; dataSourceId?: string }
  | { type: 'create'; values: FormValues; dataSourceId?: string }
  /** Changes only the Stage of a row already logged (`pageId`) in the database. */
  | { type: 'updateStage'; pageId: string; stage: string; dataSourceId?: string }
  | { type: 'verifyToken'; token: string }
  | { type: 'verifyClaudeKey'; key: string }
  | { type: 'listDatabases' }
  | { type: 'listPages' }
  /** `input`: a pasted link or ID; `dataSourceId`: one picked from Notion's search results. */
  | { type: 'addDatabase'; input?: string; dataSourceId?: string }
  | { type: 'createTracker'; parentPageId: string; title: string }
  | { type: 'createContactsDb'; parentPageId: string }
  /** Adds places to the options of the database's City column. */
  | { type: 'addPlaces'; places: string[]; dataSourceId?: string }
  | { type: 'setActiveDb'; dataSourceId: string }
  /** Reads the contacts database's columns, then stores it; '' turns contacts off. */
  | { type: 'setContactsDb'; dataSourceId: string }
  | { type: 'getContactsSchema' }
  /** `applicationId`: the job's row in the `trackerId` database. */
  | { type: 'createContact'; values: ContactValues; applicationId: string; trackerId: string }
  | { type: 'restoreSplit' }
  | { type: 'senderTab' }
  | { type: 'claude'; tabId: number }
  /** From the content script (lib/applied-watch.ts). */
  | AppliedRequest;

export interface ResponseMap extends AppliedResponses {
  getSchema: NormalizedSchema;
  extract: ExtractResult;
  findByLink: ExistingRow | null;
  create: CreatedPage;
  updateStage: null;
  verifyToken: TokenInfo;
  verifyClaudeKey: true;
  listDatabases: NotionItem[];
  listPages: NotionItem[];
  /** The database, added (or already there) and made active, with its fields matched. */
  addDatabase: TrackerDb;
  createTracker: TrackerDb;
  createContactsDb: null;
  addPlaces: NormalizedSchema;
  setActiveDb: null;
  setContactsDb: NormalizedSchema | null;
  getContactsSchema: NormalizedSchema;
  createContact: CreatedPage;
  restoreSplit: null;
  /** The tab the calling frame lives in (the in-page panel's job tab). */
  senderTab: number | null;
  claude: ClaudeSuggestion;
}

export type Response<T extends Request['type']> =
  { ok: true; data: ResponseMap[T] } | { ok: false; error: string; status?: number };

/** Sends a typed message to the background and unwraps the result (throws on error). */
export async function send<T extends Request['type']>(
  req: Extract<Request, { type: T }>,
): Promise<ResponseMap[T]> {
  const res = (await browser.runtime.sendMessage(req)) as Response<T> | undefined;
  if (!res) throw new Error('No response from background.');
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

/**
 * `url` is the posting (the Link). On a company page that embeds a posting from a job site,
 * `pageUrl` is the page around it: used for Website and as a second duplicate-check link.
 */
export interface ExtractResult {
  url: string;
  pageUrl?: string;
  job: ExtractedJob | null;
  /** The tab now shows a confirmation page; `job` is what the posting said before it. */
  remembered?: boolean;
}
