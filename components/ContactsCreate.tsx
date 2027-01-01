import { useCallback, useState } from 'react';
import { send } from '@/lib/messages';
import type { NotionItem } from '@/lib/notion';
import { CONTACTS_TITLE } from '@/lib/template';
import { ShareGuide, ShareHint, useRefreshOnReturn } from './ShareGuide';

/** Creates a contacts database in a shared page, linked to the active tracker, and uses it. */
export function ContactsCreate({
  tracker,
  onCreated,
  onHaveOne,
}: {
  tracker: string;
  onCreated: () => void;
  /** Shows "I already have one" beside the button. */
  onHaveOne?: () => void;
}) {
  const [pages, setPages] = useState<NotionItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const [parent, setParent] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy('Looking in Notion…');
    setError('');
    try {
      const list = await send({ type: 'listPages' });
      setPages(list);
      setParent((p) => p || list[0]?.id || '');
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy('');
  }, []);
  const refresh = useCallback(() => void load(), [load]);
  const empty = open && pages?.length === 0;
  useRefreshOnReturn(empty, refresh);

  const create = async () => {
    setBusy('Creating it in Notion…');
    setError('');
    try {
      await send({ type: 'createContactsDb', parentPageId: parent });
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy('');
  };

  if (!open)
    return (
      <div className="inline">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setOpen(true);
            refresh();
          }}
        >
          Create a contacts database
        </button>
        {onHaveOne && (
          <button type="button" className="ghost" onClick={onHaveOne}>
            I already have one
          </button>
        )}
      </div>
    );

  return (
    <div className="picker">
      <label className="field">
        <span className="label">Put it in this page</span>
        <select
          aria-label="Page for contacts"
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
      {empty ? (
        <ShareGuide what="page" creating="contacts database" busy={!!busy} onRefresh={refresh} />
      ) : (
        <ShareHint what="page" onRefresh={refresh} />
      )}
      <p className="muted small">
        It’s called “{CONTACTS_TITLE}” and comes with Status and Type choices, dates for follow-ups,
        and LinkedIn, Email and Job title. Each person links to their job in “{tracker}”, which gets
        a column showing them. You can change any of it in Notion.
      </p>
      <div className="inline">
        <button
          type="button"
          className="primary"
          disabled={!!busy || !parent}
          onClick={() => void create()}
        >
          Create it
        </button>
        <button type="button" className="ghost" disabled={!!busy} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      {(busy || error) && (
        <p className={`status ${error ? 'error' : 'busy'}`} role="status">
          {error || busy}
        </p>
      )}
    </div>
  );
}

/** What the options page and setup say once it's there. */
export const contactsCreated = `Created “${CONTACTS_TITLE}” in Notion and linked it to your tracker.`;
