import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { browser } from 'wxt/browser';
import { baseForRoles } from '@/lib/base';
import type { CityList } from '@/lib/places';
import { markSvg } from '@/lib/brand';
import { applySuggestion } from '@/lib/claude';
import { cheer, countToday } from '@/lib/counter';
import { today } from '@/lib/dates';
import { formatSalary, validateForm, type FormValues } from '@/lib/map';
import { send, type ExtractResult } from '@/lib/messages';
import type { CreatedPage, ExistingRow } from '@/lib/notion';
import { buildInitialValues, reconcile } from '@/lib/prefill';
import { normalizeLink } from '@/lib/url';
import {
  FIELD_BY_KEY,
  fieldOptions,
  locationOptions,
  mapProblems,
  fullRowFields,
  normalizeOrder,
  resolveMap,
  shownMap,
  type FieldKey,
  type FieldMap,
} from '@/lib/fields';
import { matchOption, type NormalizedSchema } from '@/lib/schema';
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
  type Settings,
  type TrackerDb,
} from '@/lib/storage';
import { Combobox } from './Combobox';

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

/** Applications logged today (local date). Follows saves from any form; `refresh` re-reads now. */
function useTodayCount(): [number, () => Promise<number>] {
  const [count, setCount] = useState(0);
  const refresh = useCallback(async () => {
    const n = countToday(await getTally(), today());
    setCount(n);
    return n;
  }, []);
  useEffect(() => {
    void refresh().catch(() => {});
    const onChange = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && 'tally' in changes) void refresh().catch(() => {});
    };
    browser.storage.onChanged.addListener(onChange);
    return () => browser.storage.onChanged.removeListener(onChange);
  }, [refresh]);
  return [count, refresh];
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
  const [restored, setRestored] = useState(false);
  const [todayCount, refreshTodayCount] = useTodayCount();
  const companyRef = useRef<HTMLInputElement>(null);
  /** Prefilled values; edits are compared against these to decide whether a draft is needed. */
  const initialRef = useRef<FormValues | null>(null);
  /** The Base Tachion last chose (prefill or role rule); Base follows the roles only while it holds this. */
  const autoBaseRef = useRef('');
  /** Latest values/schema/tab for async work (Claude) that finishes after later renders. */
  const valuesRef = useRef<FormValues | null>(null);
  const schemaRef = useRef<NormalizedSchema | null>(null);
  const tabIdRef = useRef<number | undefined>(undefined);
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
  /** Matched columns minus the fields ticked off (those are neither shown nor saved). */
  const map: FieldMap = useMemo(
    () => shownMap(resolveMap(db?.map, schema), db?.hidden),
    [db, schema],
  );
  const mapRef = useRef<FieldMap>({});

  useEffect(() => {
    valuesRef.current = values;
  }, [values]);
  useEffect(() => {
    schemaRef.current = schema;
  }, [schema]);
  useEffect(() => {
    mapRef.current = map;
  }, [map]);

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
      const current = valuesRef.current;
      if (!current) return;
      const sc = schemaRef.current;
      const m = mapRef.current;
      const { values: next, filled } = applySuggestion(current, initialRef.current, suggestion, {
        roleOptions: fieldOptions(sc, m, 'role'),
        cityOptions: locationOptions(sc, m).cities,
      });
      setValues(reconcile(next, sc, m));
      setAiFilled((f) => new Set([...f, ...filled]));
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

  // Esc closes the form, unless something (e.g. an open dropdown) already handled it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) void closeForm();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
      setDb(active);
      const [cached, lastBase, tabId, cityList] = await Promise.all([
        getCachedSchema(active.dataSourceId),
        getLastBase(active.dataSourceId),
        targetTabId(),
        // Bundled US city list (lib/data/us-cities.json), in its own chunk so it loads only here.
        import('@/lib/data/us-cities.json').then(
          (m) => m.default as unknown as CityList,
          () => undefined,
        ),
      ]);
      tabIdRef.current = tabId;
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
            dbRef.current = now;
            setDb(now);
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
      if (settings.anthropicKey && settings.claudeAuto && !restoredDraft && extracted.url) {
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
          .then(setDuplicate)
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
        const stored = (await getSettings()).databases.find((d) => d.dataSourceId === id) ?? next;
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

  const save = async () => {
    if (!values) return;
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
      await refreshTodayCount().catch(() => 0);
      setSaved(page);
      setPhase('saved');
      notifyPage('saved');
      if (MODE === 'split') {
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

  if (phase === 'saved' && saved) {
    return (
      <Shell switcher={switcher}>
        <div className="panel success" role="status">
          <h2>{cheer(todayCount) || 'Saved'}</h2>
          {todayCount > 0 && <p className="muted small">Saved to Notion</p>}
          <p>
            {values?.company}
            {values?.roles[0] ? ` · ${values.roles[0].trim()}` : ''}
          </p>
          <a className="button primary" href={saved.url} target="_blank" rel="noreferrer">
            Open in Notion
          </a>
          {MODE === 'split' && (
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
  const baseLabel = map.base?.trim() || 'Base';
  /** Select columns take new options; status columns can't (the Notion API refuses). */
  const isSelect = (key: FieldKey) => {
    const col = map[key];
    return !!col && schema?.properties[col]?.type === 'select';
  };

  const order = normalizeOrder(db?.fieldOrder).filter((k) => map[k]);
  // A half-width field without a partner (its buddy ticked off) takes the whole row.
  const fullRow = fullRowFields(order);

  const fieldFor = (key: FieldKey): ReactNode => {
    const wide = fullRow.has(key);
    switch (key) {
      case 'role':
        return (
          <Field key={key} label="Position/Role" ai={aiFilled.has('roles')} wide={wide}>
            <Combobox
              label="Position/Role"
              options={roleOptions}
              value={values.roles}
              multiple={false}
              onChange={(v) => {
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
              }}
              placeholder="Type to search roles"
              isNew={isText('role') ? undefined : isNewRole}
            />
          </Field>
        );
      case 'workType':
        return (
          <Field key={key} label="Work type" ai={aiFilled.has('workType')} wide={wide}>
            <Segmented
              label="Work type"
              options={loc.workTypes}
              value={values.workType}
              onChange={(v) => set('workType', v)}
            />
          </Field>
        );
      case 'city':
        return (
          <Field key={key} label="City" ai={aiFilled.has('cities')} wide={wide}>
            <Combobox
              label="City"
              options={loc.cities}
              value={values.cities}
              onChange={(v) => set('cities', v)}
              placeholder="Type to search cities"
              isNew={isText('city') ? undefined : isNewCity}
            />
          </Field>
        );
      case 'source':
      case 'stage':
        return (
          <Field key={key} label={FIELD_BY_KEY[key].label} wide={wide}>
            <Select
              label={FIELD_BY_KEY[key].label}
              options={optionsFor(key)}
              value={values[key]}
              onChange={(v) => set(key, v)}
              allowNew={isSelect(key)}
            />
          </Field>
        );
      case 'base':
        return (
          <Field key={key} label={baseLabel} ai={aiFilled.has('base')} wide={wide}>
            <Select
              label={baseLabel}
              options={optionsFor('base')}
              value={values.base}
              onChange={(v) => set('base', v)}
              allowNew={isSelect('base')}
            />
          </Field>
        );
      case 'salary':
        return (
          <Field key={key} label="Salary" ai={aiFilled.has('salary')} wide={wide}>
            <input
              aria-label="Salary"
              inputMode="decimal"
              placeholder="$"
              value={values.salary}
              onChange={(e) => set('salary', e.target.value)}
              onBlur={(e) => set('salary', formatSalary(e.target.value))}
            />
          </Field>
        );
      case 'tier':
        return (
          <Field key={key} label="Tier" wide={wide}>
            <Segmented
              label="Tier"
              options={optionsFor('tier')}
              value={values.tier}
              onChange={(v) => set('tier', v)}
            />
          </Field>
        );
      case 'dateApplied':
      case 'followUp':
        return (
          <Field key={key} label={FIELD_BY_KEY[key].label} wide={wide}>
            <input
              type="date"
              aria-label={FIELD_BY_KEY[key].label}
              value={values[key]}
              onChange={(e) => set(key, e.target.value)}
            />
          </Field>
        );
      case 'website':
      case 'contact':
        return (
          <Field key={key} label={FIELD_BY_KEY[key].label} wide={wide}>
            <input
              aria-label={FIELD_BY_KEY[key].label}
              value={values[key]}
              onChange={(e) => set(key, e.target.value)}
            />
          </Field>
        );
      case 'notes':
        return (
          <Field key={key} label="Notes" ai={aiFilled.has('notes')} wide={wide}>
            <textarea
              aria-label="Notes"
              rows={3}
              value={values.notes}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
        );
      default:
        return null;
    }
  };

  return (
    <Shell switcher={switcher}>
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
          <div className="note warn">Couldn’t refresh options from Notion: {schemaError}</div>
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
          </div>
        )}

        <div className="link-line" title={values.link}>
          {values.link || 'No link for this tab'}
        </div>

        {hasClaudeKey && (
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

        <Field label="Company" ai={aiFilled.has('company')} className="title">
          <input
            ref={companyRef}
            aria-label="Company"
            placeholder="Company"
            value={values.company}
            onChange={(e) => set('company', e.target.value)}
            required
          />
        </Field>

        <div className="fields">{order.map(fieldFor)}</div>

        {error && (
          <div className="note error" role="alert">
            {error}
          </div>
        )}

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
      </form>
    </Shell>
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

export function Shell({ children, switcher }: { children: ReactNode; switcher?: ReactNode }) {
  const [todayCount] = useTodayCount();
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
          {todayCount > 0 && (
            <span className="today-chip" title="Applications logged today">
              {todayCount} today
            </span>
          )}
        </span>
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
  base: 'Base',
  notes: 'Notes',
};

const SAVE_KEYS = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘↵' : 'Ctrl+Enter';

function Field({
  label,
  children,
  ai,
  className,
  wide,
}: {
  label: string;
  children: ReactNode;
  ai?: boolean;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={`field${className ? ` ${className}` : ''}${wide ? ' wide' : ''}${ai ? ' ai' : ''}`}
    >
      <span className="label">
        {label}
        {ai && (
          <span className="ai-badge" title="Filled by Claude. Check it before saving.">
            Claude
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

const ADD_NEW = '\u0000add';

/**
 * Dropdown over the column's options. With `allowNew` (a select column) it ends in "Add new…",
 * which turns into a text box; the typed value is shown as "(new)" and Notion adds it on save.
 */
function Select({
  label,
  options,
  value,
  onChange,
  allowNew,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  allowNew?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const isNew = !!value && !options.includes(value);

  if (adding) {
    const finish = (keep: boolean) => {
      const typed = draft.trim();
      if (keep && typed) onChange(matchOption(options, typed) ?? typed);
      setAdding(false);
      setDraft('');
    };
    return (
      <input
        aria-label={`New ${label}`}
        placeholder={`New ${label.toLowerCase()} option`}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            finish(true);
          } else if (e.key === 'Escape') {
            // Leave the text box, not the whole form.
            e.preventDefault();
            finish(false);
          }
        }}
      />
    );
  }

  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (e.target.value === ADD_NEW) setAdding(true);
        else onChange(e.target.value);
      }}
    >
      <option value="">—</option>
      {isNew && <option value={value}>{value.trim()} (new)</option>}
      {options.map((o) => (
        <option key={o} value={o}>
          {o.trim()}
        </option>
      ))}
      {allowNew && <option value={ADD_NEW}>Add new…</option>}
    </select>
  );
}

/** Single-choice buttons; clicking the selected one clears it. */
function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  if (!options.length) return <span className="muted small">No options in Notion</span>;
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          className={value === o ? 'on' : ''}
          onClick={() => onChange(value === o ? '' : o)}
        >
          {o.trim()}
        </button>
      ))}
    </div>
  );
}
