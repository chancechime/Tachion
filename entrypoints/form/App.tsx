import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { browser } from 'wxt/browser';
import { baseForRoles } from '@/lib/base';
import { loadCityList } from '@/lib/cities';
import { rankPlaces, suggestPlaces } from '@/lib/places';
import { markSvg } from '@/lib/brand';
import { applySuggestion } from '@/lib/claude';
import { cheer, countToday, todayTitle, totalLine, celebrates } from '@/lib/counter';
import { contactFromText } from '@/lib/contacts';
import { today } from '@/lib/dates';
import { factLines, type NoteSource } from '@/lib/note-suggest';
import { formatSalary, validateForm, type FormValues } from '@/lib/map';
import { send, type ExtractResult } from '@/lib/messages';
import { isTokenRejected, TOKENS_URL, type CreatedPage, type ExistingRow } from '@/lib/notion';
import { buildInitialValues, reconcile } from '@/lib/prefill';
import { normalizeLink } from '@/lib/url';
import {
  FIELD_BY_KEY,
  fieldColors,
  fieldOptions,
  isColumnGone,
  locationOptions,
  mapProblems,
  normalizeOrder,
  resolveMap,
  shownMap,
  stageGroups,
  type FieldKey,
  type FieldMap,
} from '@/lib/fields';
import {
  addText,
  choiceStyle,
  editFirstLine,
  editPay,
  fieldLabel,
  fullRowFields,
  linesNote,
  noteChips,
  payFacts,
  shownFields,
  sizeOf,
  VISUAL_SIZES,
} from '@/lib/tiles';
import { matchOption, type NormalizedSchema } from '@/lib/schema';
import { stageTrack } from '@/lib/visuals';
import { findDraft, sameValues } from '@/lib/drafts';
import {
  activeTracker,
  deleteDraft,
  getCachedSchema,
  getDrafts,
  getLastBase,
  getSettings,
  getTally,
  saveDraft,
  setLastBase,
  updateTracker,
  type Settings,
  type TrackerDb,
  saveSettings,
} from '@/lib/storage';
import { Combobox } from './Combobox';
import { ContactForm, type JobRef } from './ContactForm';
import { Field, Segmented, Select } from './controls';
import { FieldIcon, WarningIcon } from './FieldIcon';
import { UndoToast } from '@/components/UndoToast';
import { LayoutEditor, type LayoutPatch, type LayoutUndo } from './LayoutEditor';
import { leaveEditor, play, revealFilled } from './motion';
import { SavedMark } from './SavedMark';
import { StageUpdate } from './StageUpdate';
import { NotesField } from './NotesField';
import { Facts, PayView, SoonView, TileExtras, whenText } from './TileExtras';
import { optionMark } from './visuals/marks';
import { StageTrackView } from './visuals/StageTrackView';

const params = new URLSearchParams(location.search);
type Mode = 'popup' | 'split' | 'panel';
const MODE: Mode = (['split', 'panel'] as const).find((m) => m === params.get('mode')) ?? 'popup';

/** Tells the page's Tachion circle (our content script) about the panel. */
function notifyPage(kind: 'close' | 'saved') {
  if (MODE === 'panel') window.parent.postMessage({ tachion: kind }, '*');
}
const FULLSCREEN = params.get('fullscreen') === '1';
/** Opened as a tab in Chrome's Split View (no window to restore). */
const NATIVE_SPLIT = params.get('native') === '1';

/** Link of the posting being edited; its draft is discarded when the form is closed on purpose. */
let draftLink = '';

/**
 * Closes the form on purpose (X, Cancel, Esc, after Save) and discards the draft.
 * Clicking away from the toolbar popup does not run this, so the draft survives.
 * Removes the Split View tab, or restores the window split, or closes the popup.
 */
async function closeForm(): Promise<void> {
  if (draftLink) await deleteDraft(draftLink).catch(() => {});
  if (MODE === 'panel') {
    notifyPage('close');
    return;
  }
  if (NATIVE_SPLIT) {
    const tab = await browser.tabs.getCurrent();
    if (tab?.id !== undefined) await browser.tabs.remove(tab.id);
    return;
  }
  if (MODE === 'split') await send({ type: 'restoreSplit' }).catch(() => {});
  window.close();
}

type Phase = 'loading' | 'setup' | 'ready' | 'saving' | 'saved';

export async function targetTabId(): Promise<number | undefined> {
  const fromParam = Number(params.get('tabId'));
  if (Number.isInteger(fromParam) && fromParam > 0) return fromParam;
  // In-page panel: the form is an iframe inside the job tab itself.
  if (MODE === 'panel') return (await send({ type: 'senderTab' }).catch(() => null)) ?? undefined;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface Counts {
  today: number;
  total: number;
}

/** Applications logged today (local date) and in all. Follows saves from any form; `refresh` re-reads now. */
function useCounts(): [Counts, () => Promise<void>] {
  const [counts, setCounts] = useState<Counts>({ today: 0, total: 0 });
  const refresh = useCallback(async () => {
    const t = await getTally();
    setCounts({ today: countToday(t, today()), total: t.total });
  }, []);
  useEffect(() => {
    void refresh().catch(() => {});
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && 'tally' in changes) void refresh().catch(() => {});
    };
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, [refresh]);
  return [counts, refresh];
}

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [schema, setSchema] = useState<NormalizedSchema | null>(null);
  const [values, setValues] = useState<FormValues | null>(null);
  /** Raw tab/posting URL and, for an embedded posting, the company page: extra duplicate keys. */
  const [altLinks, setAltLinks] = useState<string[]>([]);
  const [duplicate, setDuplicate] = useState<ExistingRow | null>(null);
  const [confirmDup, setConfirmDup] = useState(false);
  const [error, setError] = useState('');
  const [schemaError, setSchemaError] = useState('');
  const [saved, setSaved] = useState<CreatedPage | null>(null);
  /** Contacts database, when one is chosen in options, and the job a contact is being added to. */
  const [contactsDb, setContactsDb] = useState('');
  /** Places to suggest in City, where the user is looking first (lib/places.ts). */
  const [places, setPlaces] = useState<string[]>([]);
  const [contactJob, setContactJob] = useState<JobRef | null>(null);
  /** The row a contact was just added to, so the same person isn't offered again. */
  const [contactAdded, setContactAdded] = useState('');
  const [restored, setRestored] = useState(false);
  const [counts, refreshCounts] = useCounts();
  const companyRef = useRef<HTMLInputElement>(null);
  /** Prefilled values; edits are compared against these to decide whether a draft is needed. */
  const initialRef = useRef<FormValues | null>(null);
  /** The Base Tachion last chose (prefill or role rule); Base follows the roles only while it holds this. */
  const autoBaseRef = useRef('');
  /** Latest values/schema/tab for async work (Claude) that finishes after later renders. */
  const valuesRef = useRef<FormValues | null>(null);
  const schemaRef = useRef<NormalizedSchema | null>(null);
  const tabIdRef = useRef<number | undefined>(undefined);
  const phaseRef = useRef(phase);
  const [hasClaudeKey, setHasClaudeKey] = useState(false);
  const [claude, setClaude] = useState<{ kind: 'idle' | 'busy' | 'done' | 'error'; text: string }>({
    kind: 'idle',
    text: '',
  });
  /** Fields Claude filled and the user hasn't touched since. */
  const [aiFilled, setAiFilled] = useState<Set<keyof FormValues>>(new Set());
  /** Databases in the user's order, and the one this entry goes to. */
  const [dbs, setDbs] = useState<TrackerDb[]>([]);
  const [db, setDb] = useState<TrackerDb | null>(null);
  const dbRef = useRef<TrackerDb | null>(null);
  /** Matched columns, then the same minus the fields ticked off (neither shown nor saved). */
  const fullMap: FieldMap = useMemo(() => resolveMap(db?.map, schema), [db, schema]);
  const map: FieldMap = useMemo(() => shownMap(fullMap, db?.hidden), [fullMap, db]);
  const [editingLayout, setEditingLayout] = useState(false);
  /** Edit layout was just pressed, so entering plays; not when the editor remounts. */
  const entering = useRef(false);
  const stopEditing = useCallback(() => {
    const playLeave = leaveEditor();
    flushSync(() => setEditingLayout(false));
    playLeave();
  }, []);
  const [layoutUndo, setLayoutUndo] = useState<LayoutUndo | null>(null);
  /** "Try the visual layout" hasn't been answered yet. */
  const [layoutOffer, setLayoutOffer] = useState(false);
  /** Edit mode on screen right now (Esc leaves it instead of closing the form). */
  const inEditorRef = useRef(false);
  /** Layout changes made in this form, per database: a settings read that raced one can't undo it. */
  const layoutEdits = useRef<Record<string, LayoutPatch>>({});
  const withLayoutEdits = (d: TrackerDb): TrackerDb => ({
    ...d,
    ...layoutEdits.current[d.dataSourceId],
  });
  const mapRef = useRef<FieldMap>({});
  /** Fields Claude filled a moment ago, until they've faded in. */
  const justFilled = useRef<(keyof FormValues)[]>([]);
  /** The posting's pay is on the bar (or was when the form opened): it draws only once. */
  /** What the posting says, offered while typing Notes. Claude's lines come first. */
  const [noteSource, setNoteSource] = useState<NoteSource>({ facts: [], bullets: [] });
  const payKnown = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (!values || phase !== 'ready') return;
    if (justFilled.current.length) {
      const filled = new Set<string>(
        justFilled.current.map((k) => (k === 'roles' ? 'role' : k === 'cities' ? 'city' : k)),
      );
      justFilled.current = [];
      const inOrder = ['company', ...normalizeOrder(dbRef.current?.fieldOrder)];
      revealFilled(inOrder.filter((k) => filled.has(k)));
    }
    const known = payFacts(values.notes).range !== null;
    if (known && payKnown.current === false)
      play(
        document.querySelector('.fields .pay-fill'),
        [{ transform: 'scaleX(0)' }, { transform: 'none' }],
        'draw',
      );
    payKnown.current ||= known;
  }, [values, phase]);

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    schemaRef.current = schema;
  }, [schema]);
  useEffect(() => {
    mapRef.current = map;
  }, [map]);
  useEffect(() => {
    if (editingLayout) entering.current = false;
  }, [editingLayout]);
  useEffect(() => {
    inEditorRef.current = editingLayout && phase === 'ready' && !contactJob;
  }, [editingLayout, phase, contactJob]);

  const set = useCallback(<K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setValues((v) => (v ? { ...v, [key]: value } : v));
    setAiFilled((f) => {
      if (!f.has(key)) return f;
      const next = new Set(f);
      next.delete(key);
      return next;
    });
  }, []);

  /** Asks Claude about the posting and fills only what the user hasn't filled. Nothing is saved. */
  const runClaude = useCallback(async () => {
    const tabId = tabIdRef.current;
    if (tabId === undefined) {
      setClaude({ kind: 'error', text: 'No job tab to read.' });
      return;
    }
    setClaude({ kind: 'busy', text: 'Claude is reading the posting…' });
    try {
      const suggestion = await send({ type: 'claude', tabId });
      setNoteSource((s) => ({ ...s, facts: factLines(suggestion.notes, ...s.facts) }));
      const current = valuesRef.current;
      // Already saved (or being saved): the form must keep showing what Notion got.
      if (!current || phaseRef.current !== 'ready') {
        setClaude({ kind: 'idle', text: '' });
        return;
      }
      const sc = schemaRef.current;
      const m = mapRef.current;
      const { values: next, filled } = applySuggestion(current, initialRef.current, suggestion, {
        roleOptions: fieldOptions(sc, m, 'role'),
        cityOptions: locationOptions(sc, m).cities,
        shown: m,
      });
      setValues(reconcile(next, sc, m));
      setAiFilled((f) => new Set([...f, ...filled]));
      justFilled.current = filled;
      setClaude({
        kind: 'done',
        text: filled.length
          ? `Claude filled ${filled.map((k) => FIELD_NAMES[k]).join(', ')}. Check before saving.`
          : 'Claude didn’t find anything to add.',
      });
    } catch (err) {
      setClaude({ kind: 'error', text: (err as Error).message });
    }
  }, []);

  // Esc leaves layout editing, else closes the form, unless something (e.g. an open dropdown)
  // already handled it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (inEditorRef.current) {
        // Without this Chrome closes the toolbar popup itself.
        e.preventDefault();
        stopEditing();
      } else void closeForm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stopEditing]);

  useEffect(() => {
    void (async () => {
      const settings = await getSettings();
      const active = activeTracker(settings);
      if (!settings.notionToken || !active) {
        setPhase('setup');
        return;
      }
      dbRef.current = active;
      setDbs(settings.databases);
      setLayoutOffer(settings.layoutOffer === 'pending');
      setContactsDb(settings.contactsDb);
      setDb(active);
      const [cached, lastBase, tabId, cityList] = await Promise.all([
        getCachedSchema(active.dataSourceId),
        getLastBase(active.dataSourceId),
        targetTabId(),
        // Bundled city lists (lib/data), in chunks of their own so they load only here.
        loadCityList(settings.states),
      ]);
      tabIdRef.current = tabId;
      setPlaces(rankPlaces(cityList, settings.states));
      setHasClaudeKey(!!settings.anthropicKey);
      setSchema(cached);
      schemaRef.current = cached;

      // Refresh the schema in the background; the form renders from cache meanwhile.
      const fresh = send({ type: 'getSchema', dataSourceId: active.dataSourceId }).then(
        async (s) => {
          // The first read of a database stores its matched fields; pick them up.
          const now = activeTracker(await getSettings());
          if (dbRef.current?.dataSourceId !== active.dataSourceId) return s; // switched meanwhile
          if (now?.dataSourceId === active.dataSourceId) {
            dbRef.current = withLayoutEdits(now);
            setDb(dbRef.current);
          }
          const m = resolveMap(dbRef.current?.map, s);
          setSchema(s);
          schemaRef.current = s;
          setSchemaError('');
          // Reconcile the baseline first so the refresh itself doesn't count as an edit.
          if (initialRef.current) {
            const before = initialRef.current.base;
            initialRef.current = reconcile(initialRef.current, s, m);
            // Keep Base following the roles when the refresh renamed or dropped the prefilled Base.
            if (autoBaseRef.current === before) autoBaseRef.current = initialRef.current.base;
          }
          setValues((v) => (v ? reconcile(v, s, m) : v));
          return s;
        },
        (err: Error) => {
          setSchemaError(err.message);
          return null;
        },
      );

      const extracted: ExtractResult =
        tabId !== undefined
          ? await send({ type: 'extract', tabId }).catch(() => ({ url: '', job: null }))
          : { url: '', job: null };
      const alt = [extracted.url, ...(extracted.pageUrl ? [extracted.pageUrl] : [])];
      setAltLinks(alt);
      setNoteSource({
        facts: factLines(extracted.job?.notes),
        bullets: extracted.job?.bullets ?? [],
      });
      // With no cache yet (first run), wait for the schema so dropdowns are not empty.
      const schemaNow = cached ?? (await fresh);
      const mapNow = resolveMap(dbRef.current?.map, schemaNow);
      const initial = buildInitialValues({
        url: extracted.url,
        pageUrl: extracted.pageUrl,
        job: extracted.job,
        settings: entryDefaults(settings, dbRef.current ?? active),
        schema: schemaNow,
        map: mapNow,
        lastBase,
        cityList,
        states: settings.states,
        today: today(),
      });
      initialRef.current = initial;
      autoBaseRef.current = initial.base;
      draftLink = initial.link;
      const draft = initial.link
        ? findDraft(await getDrafts().catch(() => ({})), initial.link, Date.now())
        : undefined;
      const restoredDraft = !!draft && !sameValues(draft.values, initial);
      if (draft && restoredDraft) {
        const v = reconcile(draft.values, schemaNow, mapNow);
        valuesRef.current = v;
        setValues(v);
        setRestored(true);
      } else {
        valuesRef.current = initial;
        setValues(initial);
      }
      setPhase('ready');
      // A restored draft already has what Claude found last time; don't pay for it twice.
      if (
        settings.anthropicKey &&
        settings.claudeAuto &&
        !restoredDraft &&
        extracted.url &&
        !extracted.remembered
      ) {
        void runClaude();
      }
      requestAnimationFrame(() => {
        // Don't steal focus if the user already clicked into another field.
        if (document.activeElement === document.body) companyRef.current?.focus();
      });

      if (initial.link) {
        send({
          type: 'findByLink',
          links: duplicateKeys(initial.link, alt),
          dataSourceId: active.dataSourceId,
        })
          .then((found) => {
            // Switched meanwhile: this row belongs to the other database.
            if (dbRef.current?.dataSourceId === active.dataSourceId) setDuplicate(found);
          })
          .catch(() => {});
      }
    })();
  }, [runClaude]);

  // Keep unsaved edits so the popup can close (focus moves to the page) without losing them.
  useEffect(() => {
    if (phase !== 'ready' || !values?.link) return;
    if (sameValues(values, initialRef.current)) void deleteDraft(values.link).catch(() => {});
    else void saveDraft(values.link, values).catch(() => {});
  }, [values, phase]);

  const startOver = () => {
    if (initialRef.current) setValues(initialRef.current);
    setRestored(false);
  };

  const loc = useMemo(() => locationOptions(schema, map), [schema, map]);
  const roleOptions = useMemo(() => fieldOptions(schema, map, 'role'), [schema, map]);
  const problems = useMemo(() => (schema ? mapProblems(map, schema) : []), [schema, map]);

  /**
   * Logs this entry to another database (and makes it the default). What's typed so far stays;
   * values are matched to the new database's options and the duplicate check runs there.
   */
  const switchDb = async (id: string) => {
    const next = dbs.find((d) => d.dataSourceId === id);
    if (!next || next.dataSourceId === dbRef.current?.dataSourceId) return;
    dbRef.current = next;
    setLayoutUndo(null);
    setDb(next);
    setDuplicate(null);
    setConfirmDup(false);
    setError('');
    void send({ type: 'setActiveDb', dataSourceId: id }).catch(() => {});
    const lastBase = await getLastBase(id);
    const apply = (sc: NormalizedSchema | null, stored: TrackerDb) => {
      if (dbRef.current?.dataSourceId !== id) return;
      const m = resolveMap(stored.map, sc);
      const fill = (v: FormValues) => withDefaults(reconcile(v, sc, m), stored, lastBase, sc, m);
      if (initialRef.current) initialRef.current = fill(initialRef.current);
      autoBaseRef.current = initialRef.current?.base ?? '';
      setSchema(sc);
      schemaRef.current = sc;
      setValues((v) => (v ? fill(v) : v));
    };
    apply(await getCachedSchema(id), next);
    send({ type: 'getSchema', dataSourceId: id })
      .then(async (sc) => {
        const stored = withLayoutEdits(
          (await getSettings()).databases.find((d) => d.dataSourceId === id) ?? next,
        );
        if (dbRef.current?.dataSourceId === id) {
          dbRef.current = stored;
          setDb(stored);
        }
        apply(sc, stored);
        setSchemaError('');
      })
      .catch((err: Error) => setSchemaError(err.message));
    const link = valuesRef.current?.link;
    if (link) {
      send({ type: 'findByLink', links: duplicateKeys(link, altLinks), dataSourceId: id })
        .then((found) => {
          if (dbRef.current?.dataSourceId === id) setDuplicate(found);
        })
        .catch(() => {});
    }
  };

  /** The visual layout would change something: one of its fields is in the form. */
  const canDraw = (Object.keys(VISUAL_SIZES) as FieldKey[]).some((key) => map[key]);
  const tryVisualLayout = () => {
    const sizes = dbRef.current?.sizes ?? {};
    changeLayout({ sizes: { ...VISUAL_SIZES } });
    setLayoutUndo({ text: 'Visual layout on', patch: () => ({ sizes }) });
  };
  const declineLayout = () => {
    setLayoutOffer(false);
    focusEditLayout();
    saveSettings({ layoutOffer: 'done' }).catch((err: Error) => setError(err.message));
  };

  /** Stores a layout change right away, so closing the popup mid-edit loses nothing. */
  const changeLayout = (patch: LayoutPatch) => {
    const current = dbRef.current;
    if (!current) return;
    const id = current.dataSourceId;
    const next = { ...current, ...patch };
    layoutEdits.current[id] = { ...layoutEdits.current[id], ...patch };
    dbRef.current = next;
    setDb(next);
    if (patch.sizes) setLayoutOffer(false);
    // Undoing Reset would also undo what came after it; a hidden field can still come back.
    setLayoutUndo((u) => (u?.hid && next.hidden.includes(u.hid) ? u : null));
    // Switching away and back starts from this list.
    setDbs((all) => all.map((d) => (d.dataSourceId === id ? next : d)));
    updateTracker(id, patch)
      .then(async () => {
        // The banner's row was read through the old columns (its stage, for one): read it again.
        const link = valuesRef.current?.link;
        if (!patch.map || !duplicate || !link) return;
        const found = await send({
          type: 'findByLink',
          links: duplicateKeys(link, altLinks),
          dataSourceId: id,
        });
        if (found && dbRef.current?.dataSourceId === id) setDuplicate(found);
      })
      .catch((err: Error) => setError(err.message));
    if (patch.map) {
      // Another column: match the values to its options, as when switching databases.
      const sc = schemaRef.current;
      const m = resolveMap(next.map, sc);
      if (initialRef.current) {
        const before = initialRef.current.base;
        initialRef.current = reconcile(initialRef.current, sc, m);
        if (autoBaseRef.current === before) autoBaseRef.current = initialRef.current.base;
      }
      setValues((v) => (v ? reconcile(v, sc, m) : v));
    }
  };

  const save = async () => {
    if (!values || editingLayout) return;
    const problem = validateForm(values);
    if (problem) {
      setError(problem);
      return;
    }
    if (duplicate && !confirmDup) {
      setConfirmDup(true);
      return;
    }
    setError('');
    setPhase('saving');
    try {
      if (!duplicate) {
        const found = await send({
          type: 'findByLink',
          links: duplicateKeys(values.link, altLinks),
          dataSourceId: db?.dataSourceId,
        });
        if (found) {
          setDuplicate(found);
          setPhase('ready');
          return;
        }
      }
      const page = await send({ type: 'create', values, dataSourceId: db?.dataSourceId });
      await deleteDraft(values.link).catch(() => {});
      if (values.base && db) await setLastBase(db.dataSourceId, values.base);
      await refreshCounts().catch(() => {});
      setSaved(page);
      setPhase('saved');
      notifyPage('saved');
      // With contacts on, stay open so one can be added.
      if (MODE === 'split' && !contactsDb) {
        setTimeout(() => {
          void closeForm();
        }, 1500);
      }
    } catch (err) {
      setError((err as Error).message);
      setPhase('ready');
    }
  };

  const close = () => {
    void closeForm();
  };

  const switcher =
    dbs.length > 1 && db ? (
      <select
        className="db-switch"
        aria-label="Database"
        title="Database this entry goes to"
        value={db.dataSourceId}
        disabled={phase === 'saving' || phase === 'saved'}
        onChange={(e) => void switchDb(e.target.value)}
      >
        {dbs.map((d) => (
          <option key={d.dataSourceId} value={d.dataSourceId}>
            {d.title || 'Untitled database'}
          </option>
        ))}
      </select>
    ) : null;

  if (phase === 'loading') {
    return (
      <Shell>
        <p className="muted center">Reading the page…</p>
      </Shell>
    );
  }

  if (phase === 'setup') {
    return (
      <Shell>
        <div className="panel">
          <h2>Connect Notion</h2>
          <p>Connect your Notion workspace and choose (or create) a tracker to start logging.</p>
          <button
            className="primary"
            onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/setup.html') })}
          >
            Set up Tachion
          </button>
        </div>
      </Shell>
    );
  }

  if (contactJob && db) {
    return (
      <Shell>
        <ContactForm
          job={contactJob}
          contactsDb={contactsDb}
          trackerId={db.dataSourceId}
          onSaved={() => setContactAdded(contactJob.id)}
          onBack={() => setContactJob(null)}
        />
      </Shell>
    );
  }

  /** Opens the contact form for a row, starting from its Contact text. */
  const addContact = (id: string, company: string, contact: string) =>
    setContactJob({
      id,
      company,
      role: values?.roles[0] ?? '',
      contact: contactAdded === id ? '' : contact,
    });

  if (phase === 'saved' && saved) {
    const person = contactFromText(values?.contact ?? '').name;
    return (
      <Shell switcher={switcher}>
        <div className="panel success" role="status">
          <SavedMark full={celebrates(counts.today)} />
          <h2>{cheer(counts.today) || 'Saved'}</h2>
          {counts.today > 0 && <p className="muted small">Saved to Notion</p>}
          <p>
            {values?.company}
            {values?.roles[0] ? ` · ${values.roles[0].trim()}` : ''}
          </p>
          <a className="button primary" href={saved.url} target="_blank" rel="noreferrer">
            Open in Notion
          </a>
          {counts.total > 0 && <p className="muted small">{totalLine(counts.total)}</p>}
          {contactsDb && (
            <div className="row">
              <button
                type="button"
                className="ghost"
                onClick={() => addContact(saved.id, values?.company ?? '', values?.contact ?? '')}
              >
                {contactAdded === saved.id
                  ? 'Add another contact'
                  : person
                    ? `Add ${person} to contacts`
                    : 'Add a contact'}
              </button>
              {MODE === 'split' && (
                <button type="button" className="ghost" onClick={close}>
                  Done
                </button>
              )}
            </div>
          )}
          {MODE === 'split' && !contactsDb && (
            <p className="muted small">{NATIVE_SPLIT ? 'Closing…' : 'Restoring your window…'}</p>
          )}
        </div>
      </Shell>
    );
  }

  if (!values) return null;
  const optionsFor = (key: FieldKey) => fieldOptions(schema, map, key);
  const isNewRole = (v: string) => schema !== null && !matchOption(roleOptions, v);
  const isNewCity = (v: string) => schema !== null && !matchOption(loc.cities, v);
  /** A text column takes any value; option columns get a dropdown or segmented control. */
  const isText = (key: FieldKey) => {
    const col = map[key];
    return !!col && schema?.properties[col]?.type === 'rich_text';
  };
  const baseLabel = fieldLabel('base', map);
  /** Select columns take new options; status columns can't (the Notion API refuses). */
  const isSelect = (key: FieldKey) => {
    const col = map[key];
    return !!col && schema?.properties[col]?.type === 'select';
  };

  const order = shownFields(db?.fieldOrder, map);
  // A Half tile without a partner (its buddy ticked off) takes the whole row, with Half content.
  const fullRow = fullRowFields(order, db?.sizes);

  const setRoles = (v: string[]) => {
    set('roles', v);
    const cur = valuesRef.current;
    const next =
      cur &&
      baseForRoles(
        v,
        cur.base,
        autoBaseRef.current,
        initialRef.current?.base ?? '',
        optionsFor('base'),
      );
    if (next) {
      autoBaseRef.current = next;
      set('base', next);
    }
  };

  /** A field with one value out of a list: a dropdown or buttons, by its tile's size. */
  const choice = (
    key: 'workType' | 'source' | 'stage' | 'base' | 'tier',
    label: string,
    options: string[],
    allowNew = false,
  ) => {
    const size = sizeOf(key, db?.sizes);
    const props = {
      label,
      options,
      value: values[key],
      onChange: (v: string) => set(key, v),
      allowNew,
      mark: optionMark(key, options, fieldColors(schema, map, key)),
    };
    if (choiceStyle(key, size, options.length) === 'dropdown')
      return <Select {...props} empty={addText(key, map)} />;
    if (key === 'tier' && size === 'full')
      // One set of bars for the current tier; at Tall each option has its own.
      return (
        <div className="tile-with-bars">
          {props.mark(values.tier)}
          <Segmented {...props} mark={undefined} />
        </div>
      );
    return <Segmented {...props} wrap={size === 'tall'} />;
  };

  const fieldFor = (key: FieldKey): ReactNode => {
    const size = sizeOf(key, db?.sizes);
    const gone = isColumnGone(schema, map, key);
    const tile = {
      size,
      fieldKey: key,
      wide: fullRow.has(key),
      icon: gone ? <WarningIcon /> : <FieldIcon fieldKey={key} />,
    };
    if (gone)
      return (
        <Field key={key} label={fieldLabel(key, map)} className="gone" {...tile}>
          <span>
            Column is gone.{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => void browser.runtime.openOptionsPage()}
            >
              Fix in options
            </button>
          </span>
        </Field>
      );
    const extras = { fieldKey: key, size, values };
    switch (key) {
      case 'role':
        return (
          <Field key={key} label="Position/Role" ai={aiFilled.has('roles')} {...tile}>
            <Combobox
              label="Position/Role"
              options={roleOptions}
              value={values.roles}
              multiple={false}
              onChange={setRoles}
              placeholder={addText('role', map)}
              isNew={isText('role') ? undefined : isNewRole}
              tagNew={size !== 'half'}
            />
            <TileExtras {...extras} options={roleOptions} onPick={(v) => setRoles([v])} />
          </Field>
        );
      case 'workType':
        return (
          <Field key={key} label="Work type" ai={aiFilled.has('workType')} {...tile}>
            {choice('workType', 'Work type', loc.workTypes)}
            {size === 'tall' && map.city && values.cities.length > 0 && (
              <span className="tile-extra-line">
                {values.cities.map((c) => c.trim()).join(', ')}
              </span>
            )}
          </Field>
        );
      case 'city':
        return (
          <Field key={key} label="City" ai={aiFilled.has('cities')} {...tile}>
            <Combobox
              label="City"
              options={loc.cities}
              suggest={(q) => suggestPlaces(places, q, [...loc.cities, ...values.cities])}
              value={values.cities}
              onChange={(v) => set('cities', v)}
              placeholder={values.cities.length ? 'Add another' : addText('city', map)}
              isNew={isText('city') ? undefined : isNewCity}
              tagNew={size !== 'half'}
            />
            {/* Suggestions resemble the last city, so picking one replaces it. */}
            <TileExtras
              {...extras}
              options={loc.cities}
              onPick={(v) => set('cities', [...values.cities.slice(0, -1), v])}
            />
          </Field>
        );
      case 'stage': {
        const track = stageTrack(values.stage, optionsFor('stage'), stageGroups(schema, map));
        const steps = size !== 'half' && track.kind !== 'none';
        return (
          <Field key={key} label="Stage" {...tile}>
            {steps && (
              <StageTrackView
                track={track}
                current={values.stage}
                onPick={(v) => set('stage', v)}
                pointerOnly={size === 'tall'}
              />
            )}
            {(!steps || size === 'tall' || track.kind === 'groups') &&
              choice('stage', 'Stage', optionsFor('stage'), isSelect('stage'))}
          </Field>
        );
      }
      case 'source':
        return (
          <Field key={key} label={FIELD_BY_KEY[key].label} {...tile}>
            {choice(key, FIELD_BY_KEY[key].label, optionsFor(key), isSelect(key))}
          </Field>
        );
      case 'base':
        return (
          <Field key={key} label={baseLabel} ai={aiFilled.has('base')} {...tile}>
            {choice('base', baseLabel, optionsFor('base'), isSelect('base'))}
          </Field>
        );
      case 'salary': {
        // A click anywhere else on the tile goes to the amount.
        const edit = (e: MouseEvent<HTMLElement>) => {
          const input = e.currentTarget.querySelector('input');
          // The posting's lowest and highest pay have boxes of their own.
          if (!input || e.target instanceof HTMLInputElement) return;
          input.focus();
          input.select();
        };
        return (
          <Field key={key} label="Salary" ai={aiFilled.has('salary')} onClick={edit} {...tile}>
            <input
              aria-label="Salary"
              className={size === 'tall' ? 'big' : undefined}
              inputMode="decimal"
              placeholder={addText('salary', map)}
              value={values.salary}
              onChange={(e) => set('salary', e.target.value)}
              onBlur={(e) => set('salary', formatSalary(e.target.value))}
            />
            <PayView
              notes={values.notes}
              salary={values.salary}
              size={size}
              onRange={(range) => set('notes', editPay(values.notes, range))}
            />
          </Field>
        );
      }
      case 'tier':
        return (
          <Field key={key} label="Tier" {...tile}>
            {choice('tier', 'Tier', optionsFor('tier'))}
          </Field>
        );
      case 'dateApplied':
      case 'followUp': {
        const large = key === 'followUp' && size === 'tall';
        return (
          <Field
            key={key}
            label={FIELD_BY_KEY[key].label}
            note={large ? undefined : whenText(values[key])}
            {...tile}
          >
            {large && <SoonView date={values.followUp} />}
            <input
              type="date"
              aria-label={FIELD_BY_KEY[key].label}
              value={values[key]}
              onChange={(e) => set(key, e.target.value)}
            />
            <TileExtras {...extras} onPick={(v) => set(key, v)} />
          </Field>
        );
      }
      case 'website':
      case 'contact':
        return (
          <Field key={key} label={FIELD_BY_KEY[key].label} {...tile}>
            <input
              aria-label={FIELD_BY_KEY[key].label}
              placeholder={addText(key, map)}
              value={values[key]}
              onChange={(e) => set(key, e.target.value)}
            />
          </Field>
        );
      case 'notes':
        return (
          <Field
            key={key}
            label="Notes"
            ai={aiFilled.has('notes')}
            note={size === 'full' ? linesNote(values.notes) : undefined}
            {...tile}
          >
            {size === 'tall' && <Facts items={noteChips(values.notes).chips} />}
            <NotesField
              notes={values.notes}
              source={noteSource}
              tall={size === 'tall'}
              placeholder={addText('notes', map)}
              onChange={(text) =>
                set('notes', size === 'tall' ? text : editFirstLine(values.notes, text))
              }
            />
          </Field>
        );
      default:
        return null;
    }
  };

  return (
    <Shell switcher={switcher} onDone={editingLayout ? stopEditing : undefined}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          if (e.metaKey || e.ctrlKey) {
            e.preventDefault();
            void save();
          } else if ((e.target as HTMLElement).tagName === 'INPUT') {
            // Plain Enter in a text field should not save by accident; ⌘/Ctrl+Enter saves.
            e.preventDefault();
          }
        }}
      >
        {FULLSCREEN && (
          <div className="note">
            Split mode can’t resize a fullscreen window. Exit fullscreen to use it.
          </div>
        )}
        {restored && (
          <div className="note" role="status">
            Restored your unsaved edits.{' '}
            <button type="button" className="link-button" onClick={startOver}>
              Start over
            </button>
          </div>
        )}
        {schemaError && (
          <div className="note warn">
            Couldn’t refresh options from Notion: {schemaError}
            {isTokenRejected(schemaError) && <NewToken />}
          </div>
        )}
        {problems.length > 0 && (
          <div className="note warn">
            {problems.join('. ')}.{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => void browser.runtime.openOptionsPage()}
            >
              Fix in options
            </button>
          </div>
        )}
        {duplicate && (
          <div className="note dup" role="alert">
            Already logged{duplicate.company ? ` (${duplicate.company})` : ''}
            {duplicate.dateApplied ? ` on ${formatDate(duplicate.dateApplied)}` : ''} ·{' '}
            <a href={duplicate.url} target="_blank" rel="noreferrer">
              Open in Notion
            </a>
            {contactsDb && (
              <>
                {' · '}
                <button
                  type="button"
                  className="link-button"
                  onClick={() =>
                    addContact(
                      duplicate.id,
                      duplicate.company ?? values.company,
                      values.contact.trim() || (duplicate.contact ?? ''),
                    )
                  }
                >
                  Add a contact
                </button>
              </>
            )}
            <StageUpdate
              key={`${duplicate.id} ${map.stage}`}
              row={duplicate}
              options={optionsFor('stage')}
              dataSourceId={db?.dataSourceId}
              onUpdated={(stage) =>
                setDuplicate((d) => (d?.id === duplicate.id ? { ...d, stage } : d))
              }
            />
          </div>
        )}

        <div className="link-line" title={values.link}>
          {values.link || 'No link for this tab'}
        </div>

        {hasClaudeKey && !editingLayout && (
          <div className={`claude-bar ${claude.kind}`}>
            <button
              type="button"
              className="ghost"
              onClick={() => void runClaude()}
              disabled={claude.kind === 'busy' || !values.link}
            >
              {claude.kind === 'busy' ? 'Reading…' : 'Fill with Claude'}
            </button>
            {claude.text && (
              <span className="claude-status" role="status">
                {claude.text}
              </span>
            )}
          </div>
        )}

        <Field label="Company" ai={aiFilled.has('company')} className="title" fieldKey="company">
          <input
            ref={companyRef}
            aria-label="Company"
            placeholder="Company"
            value={values.company}
            onChange={(e) => set('company', e.target.value)}
            readOnly={editingLayout}
            required
          />
        </Field>

        {editingLayout && db ? (
          <LayoutEditor
            key={db.dataSourceId}
            db={db}
            map={fullMap}
            schema={schema}
            values={values}
            onChange={changeLayout}
            undo={layoutUndo}
            onUndoable={setLayoutUndo}
            entering={entering.current}
          />
        ) : (
          <>
            {/* Another tracker starts fresh, so its values don't slide over from this one's. */}
            <div key={db?.dataSourceId} className="fields">
              {order.map(fieldFor)}
            </div>
            {layoutOffer && db && !Object.keys(db.sizes).length && canDraw && (
              <div className="layout-offer">
                <span>See pay, stage and follow-up drawn on their tiles.</span>
                <button type="button" className="ghost" onClick={tryVisualLayout}>
                  Try the visual layout
                </button>
                <button type="button" className="link-button" onClick={declineLayout}>
                  No thanks
                </button>
              </div>
            )}
            <div className="layout-row">
              {layoutUndo && (
                <UndoToast
                  text={layoutUndo.text}
                  takeFocus={!inEditorRef.current}
                  onUndo={() => {
                    if (db) changeLayout(layoutUndo.patch(db));
                    setLayoutUndo(null);
                    focusEditLayout();
                  }}
                  onClose={() => setLayoutUndo(null)}
                />
              )}
              <EditLayoutButton
                disabled={phase === 'saving'}
                returning={inEditorRef.current}
                onClick={() => {
                  entering.current = true;
                  setEditingLayout(true);
                }}
              />
            </div>
          </>
        )}

        {error && (
          <div className="note error" role="alert">
            {error}
            {isTokenRejected(error) && <NewToken />}
          </div>
        )}

        {!editingLayout && (
          <footer className="actions">
            <span className="hint" aria-hidden="true">
              {SAVE_KEYS} to save
            </span>
            <button type="button" className="ghost" onClick={close}>
              Cancel
            </button>
            <button
              type="submit"
              className={`primary${duplicate ? ' warn' : ''}`}
              disabled={phase === 'saving'}
            >
              {phase === 'saving'
                ? 'Saving…'
                : duplicate
                  ? confirmDup
                    ? 'Confirm: save duplicate'
                    : 'Save anyway'
                  : 'Save'}
            </button>
          </footer>
        )}
      </form>
    </Shell>
  );
}

/** For answers whose own button goes away, so the keyboard keeps its place. */
const focusEditLayout = () =>
  document.querySelector<HTMLElement>('.edit-layout')?.focus({ preventScroll: true });

/** Quiet button after the last tile. Takes the focus back when edit mode ends. */
function EditLayoutButton({
  disabled,
  returning,
  onClick,
}: {
  disabled: boolean;
  returning: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const focus = useRef(returning);
  useEffect(() => {
    // Without scrolling: the result of the edit stays in view.
    if (focus.current) ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button ref={ref} type="button" className="edit-layout" disabled={disabled} onClick={onClick}>
      Edit layout
    </button>
  );
}

/** Follow-up offset (global) plus the database's own defaults, for prefill. */
function entryDefaults(settings: Settings, db: TrackerDb) {
  return {
    followUpDays: settings.followUpDays,
    defaultStage: db.defaultStage,
    defaultTier: db.defaultTier,
    defaultBase: db.defaultBase,
  };
}

/** After a switch: empty Stage, Tier and Base take the new database's defaults. */
function withDefaults(
  v: FormValues,
  db: TrackerDb,
  lastBase: string,
  schema: NormalizedSchema | null,
  map: FieldMap,
): FormValues {
  const next = {
    ...v,
    stage: v.stage || db.defaultStage,
    tier: v.tier || db.defaultTier,
    base: v.base || lastBase || db.defaultBase,
  };
  return reconcile(next, schema, map);
}

/** Static SVG from lib/brand (no user data). */
const MARK_18 = markSvg(18);

/** Switches between logging a posting and finding jobs (set by Root). */
export const ViewContext = createContext<{ finding: boolean; toggle: () => void }>({
  finding: false,
  toggle: () => {},
});

/** After "Notion rejected the token": where to make a new one, and where to paste it. */
function NewToken() {
  return (
    <>
      {' '}
      <a href={TOKENS_URL} target="_blank" rel="noreferrer">
        Make a new token
      </a>
      {' · '}
      <button
        type="button"
        className="link-button"
        onClick={() => void browser.runtime.openOptionsPage()}
      >
        Open options
      </button>
    </>
  );
}

export function Shell({
  children,
  switcher,
  onDone,
}: {
  children: ReactNode;
  switcher?: ReactNode;
  /** While editing the layout, Done takes the place of the header's buttons. */
  onDone?: () => void;
}) {
  const [counts] = useCounts();
  const { finding, toggle } = useContext(ViewContext);
  return (
    <div className={`shell mode-${MODE}`}>
      <header className="top">
        <span className="brand">
          <span
            className="brand-mark"
            title="Tachion"
            dangerouslySetInnerHTML={{ __html: MARK_18 }}
          />
          {/* With several databases the switcher takes the wordmark's place. */}
          {switcher ?? (
            <>
              Tachion
              <span className="brand-sub">{finding ? 'Find jobs' : 'Quick note'}</span>
            </>
          )}
          {counts.today > 0 && (
            <span className="today-chip" title={todayTitle(counts.today, counts.total)}>
              {counts.today} today
            </span>
          )}
        </span>
        {onDone ? (
          <button type="button" className="primary done-button" onClick={onDone}>
            Done
          </button>
        ) : (
          <div className="top-actions">
            <button type="button" className="view-button" onClick={toggle}>
              {finding ? 'Log a job' : 'Find jobs'}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Options"
              title="Options"
              onClick={() => void browser.runtime.openOptionsPage()}
            >
              ⚙
            </button>
            <button
              type="button"
              className="icon-button close-button"
              aria-label="Close"
              title="Close (Esc)"
              onClick={() => void closeForm()}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path
                  d="M1 1l10 10M11 1L1 11"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        )}
      </header>
      {children}
    </div>
  );
}

/** Link plus the raw URLs (and their cleaned forms), without blanks or repeats. */
function duplicateKeys(link: string, alt: string[]): string[] {
  return [...new Set([link, ...alt, ...alt.map(normalizeLink)].filter(Boolean))];
}

const FIELD_NAMES: Partial<Record<keyof FormValues, string>> = {
  company: 'Company',
  roles: 'Role',
  cities: 'City',
  workType: 'Work type',
  salary: 'Salary',
  base: 'Resume',
  notes: 'Notes',
};

const SAVE_KEYS = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl+Enter';
