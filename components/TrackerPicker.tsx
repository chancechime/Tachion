import { useCallback, useEffect, useState } from 'react';
import { send } from '@/lib/messages';
import type { NotionItem } from '@/lib/notion';
import type { TrackerDb } from '@/lib/storage';
import { TRACKER_TITLE } from '@/lib/template';
import { ShareGuide, ShareHint, useRefreshOnReturn, useTokenKind } from './ShareGuide';

type Mode = 'existing' | 'create' | 'paste';
type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text: string };

const MODES: [Mode, string][] = [
  ['existing', 'Use a database'],
  ['create', 'Create a tracker'],
  ['paste', 'Paste a link'],
];

/**
 * Adds a Notion database to Tachion: one the token can already see, a new tracker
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
  const kind = useTokenKind();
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

  const empty =
    (mode === 'existing' && dbs?.length === 0) || (mode === 'create' && pages?.length === 0);
  useRefreshOnReturn(
    empty,
    useCallback(() => void load(mode), [load, mode]),
  );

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

  const refresh = () => void load(mode);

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
              {!dbs?.length && <option value="">No databases found yet</option>}
              {dbs?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                  {known.includes(d.id) ? ' (added)' : ''}
                </option>
              ))}
            </select>
          </label>
          {dbs?.length === 0 ? (
            <ShareGuide what="database" busy={busy} onRefresh={refresh}>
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
            </ShareGuide>
          ) : (
            <ShareHint what="database" onRefresh={refresh} />
          )}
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
              {!pages?.length && <option value="">No pages found yet</option>}
              {pages?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
          {pages?.length === 0 ? (
            <ShareGuide what="page" busy={busy} onRefresh={refresh} />
          ) : (
            <ShareHint what="page" onRefresh={refresh} />
          )}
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
            In Notion, open the database as a full page and copy its link.
            {kind === 'connection' && ' Your connection must be added to it (••• → Connections).'}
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
