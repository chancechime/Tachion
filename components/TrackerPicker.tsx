import { useCallback, useEffect, useState } from 'react';
import { send } from '@/lib/messages';
import type { NotionItem } from '@/lib/notion';
import type { TrackerDb } from '@/lib/storage';
import { TRACKER_TITLE } from '@/lib/template';

type Mode = 'existing' | 'create' | 'paste';
type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text: string };

const MODES: [Mode, string][] = [
  ['existing', 'Use a database'],
  ['create', 'Create a tracker'],
  ['paste', 'Paste a link'],
];

/**
 * Adds a Notion database to Tachion: one the integration can already see, a new tracker
 * created under a shared page, or a pasted link or ID. The added database becomes active.
 */
export function TrackerPicker({
  onAdded,
  known = [],
}: {
  onAdded: (db: TrackerDb) => void;
  /** Data source IDs already added (marked in the list). */
  known?: string[];
}) {
  const [mode, setMode] = useState<Mode>('existing');
  const [dbs, setDbs] = useState<NotionItem[] | null>(null);
  const [pages, setPages] = useState<NotionItem[] | null>(null);
  const [choice, setChoice] = useState('');
  const [parent, setParent] = useState('');
  const [name, setName] = useState(TRACKER_TITLE);
  const [pasted, setPasted] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' });

  const load = useCallback(async (which: Mode) => {
    if (which === 'paste') return;
    setStatus({ kind: 'busy', text: 'Looking in Notion…' });
    try {
      if (which === 'existing') {
        const list = await send({ type: 'listDatabases' });
        setDbs(list);
        setChoice((c) => c || list[0]?.id || '');
      } else {
        const list = await send({ type: 'listPages' });
        setPages(list);
        setParent((p) => p || list[0]?.id || '');
      }
      setStatus({ kind: 'idle', text: '' });
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    void load(mode);
  }, [mode, load]);

  // Coming back from Notion (after sharing something) refreshes an empty list by itself.
  const empty =
    (mode === 'existing' && dbs?.length === 0) || (mode === 'create' && pages?.length === 0);
  useEffect(() => {
    if (!empty) return;
    const onBack = () => {
      if (document.visibilityState === 'visible') void load(mode);
    };
    window.addEventListener('focus', onBack);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      window.removeEventListener('focus', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [empty, mode, load]);

  const run = async (fn: () => Promise<TrackerDb>, busy: string) => {
    setStatus({ kind: 'busy', text: busy });
    try {
      const db = await fn();
      setStatus({ kind: 'ok', text: `Connected to “${db.title || 'database'}”.` });
      onAdded(db);
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message });
    }
  };

  const busy = status.kind === 'busy';

  /** Step-by-step sharing, shown when Notion returns nothing for Tachion. */
  const shareGuide = (what: 'database' | 'page') => (
    <div className="share-guide" role="note">
      <p>
        <strong>
          {what === 'database'
            ? 'Notion hasn’t shared any databases with Tachion yet.'
            : 'Tachion can only create a tracker inside a page you share with it.'}
        </strong>
      </p>
      <ol>
        {what === 'database' ? (
          <li>In Notion, open your job tracker as a full page.</li>
        ) : (
          <li>In Notion, open the page to keep the tracker in, or create one (e.g. “Job hunt”).</li>
        )}
        <li>
          Click <strong>•••</strong> at the top right, then <strong>Connections</strong>, and pick
          your integration by name. Confirm.
        </li>
        <li>Come back to this tab. The list refreshes by itself.</li>
      </ol>
      <p className="muted small">
        Or open your integration at notion.so/profile/integrations, go to <strong>Access</strong>,
        and choose the pages there.
      </p>
      <div className="inline">
        <button type="button" className="ghost" disabled={busy} onClick={() => void load(mode)}>
          Refresh now
        </button>
        {what === 'database' && (
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setMode('create');
              setStatus({ kind: 'idle', text: '' });
            }}
          >
            No tracker yet? Create one
          </button>
        )}
      </div>
    </div>
  );
  const shareHint = (what: string) => (
    <p className="muted small">
      Don’t see it? In Notion, open the {what}, click ••• → Connections and add your integration,
      then{' '}
      <button type="button" className="link-button" onClick={() => void load(mode)}>
        refresh
      </button>
      .
    </p>
  );

  return (
    <div className="picker">
      <div className="segmented" role="radiogroup" aria-label="How to connect a database">
        {MODES.map(([m, title]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            className={mode === m ? 'on' : ''}
            onClick={() => {
              setMode(m);
              setStatus({ kind: 'idle', text: '' });
            }}
          >
            {title}
          </button>
        ))}
      </div>

      {mode === 'existing' && (
        <>
          <label className="field">
            <span className="label">Database</span>
            <select
              aria-label="Database"
              value={choice}
              disabled={!dbs?.length}
              onChange={(e) => setChoice(e.target.value)}
            >
              {!dbs?.length && <option value="">No databases shared with Tachion yet</option>}
              {dbs?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                  {known.includes(d.id) ? ' (added)' : ''}
                </option>
              ))}
            </select>
          </label>
          {dbs?.length === 0 ? shareGuide('database') : shareHint('database')}
          <div className="inline">
            <button
              type="button"
              className="primary"
              disabled={busy || !choice}
              onClick={() =>
                void run(() => send({ type: 'addDatabase', dataSourceId: choice }), 'Connecting…')
              }
            >
              Use this database
            </button>
          </div>
        </>
      )}

      {mode === 'create' && (
        <>
          <label className="field">
            <span className="label">Put it in this page</span>
            <select
              aria-label="Parent page"
              value={parent}
              disabled={!pages?.length}
              onChange={(e) => setParent(e.target.value)}
            >
              {!pages?.length && <option value="">No pages shared with Tachion yet</option>}
              {pages?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          {pages?.length === 0 ? shareGuide('page') : shareHint('page')}
          <label className="field">
            <span className="label">Name</span>
            <input
              aria-label="Tracker name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p className="muted small">
            Columns: Company, Position, Link, Website, Date applied, Stage, Source, Location,
            Salary, Tier, Follow-up, Contact, Notes and Resume. You can rename or add columns in
            Notion later and match them here.
          </p>
          <div className="inline">
            <button
              type="button"
              className="primary"
              disabled={busy || !parent}
              onClick={() =>
                void run(
                  () => send({ type: 'createTracker', parentPageId: parent, title: name }),
                  'Creating the tracker in Notion…',
                )
              }
            >
              Create tracker
            </button>
          </div>
        </>
      )}

      {mode === 'paste' && (
        <>
          <label className="field">
            <span className="label">Database link or ID</span>
            <input
              aria-label="Database link or ID"
              spellCheck={false}
              placeholder="https://www.notion.so/…"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
            />
          </label>
          <p className="muted small">
            In Notion, open the database as a full page and copy its link. The integration must be
            connected to it (••• → Connections).
          </p>
          <div className="inline">
            <button
              type="button"
              className="primary"
              disabled={busy || !pasted.trim()}
              onClick={() =>
                void run(() => send({ type: 'addDatabase', input: pasted }), 'Connecting…')
              }
            >
              Connect
            </button>
          </div>
        </>
      )}

      {status.text && (
        <p className={`status ${status.kind}`} role="status">
          {status.text}
        </p>
      )}
    </div>
  );
}
