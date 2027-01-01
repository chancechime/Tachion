import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { contactColumns, findContactsDb, linkedFirst } from '@/lib/contacts';
import { send } from '@/lib/messages';
import type { NotionItem } from '@/lib/notion';
import type { NormalizedSchema } from '@/lib/schema';
import { activeTracker, type Settings } from '@/lib/storage';
import { ContactsCreate, contactsCreated } from './ContactsCreate';
import { ShareHint } from './ShareGuide';

/**
 * Chooses the database people are saved to, and says how it links to the trackers.
 * `existing`: for someone who says they have one (setup). It picks the one linked to their tracker,
 * or else opens the list with linked databases first.
 */
export function ContactsPicker({
  settings,
  onSaved,
  existing,
}: {
  settings: Settings;
  onSaved: () => void;
  existing?: { trackerSchema: NormalizedSchema | null };
}) {
  const [dbs, setDbs] = useState<NotionItem[]>([]);
  const select = useRef<HTMLSelectElement>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error' | 'busy'; text: string } | null>(
    null,
  );
  const { contactsDb, notionToken, databases, activeDb } = settings;

  const load = () =>
    send({ type: 'listDatabases' }).then(setDbs, (err: Error) =>
      setStatus({ kind: 'error', text: err.message }),
    );
  useEffect(() => {
    if (!notionToken) return;
    if (existing) void findExisting();
    else void load();
    // Once per token: looking again would undo what the user picked.
  }, [notionToken]);

  const choose = async (id: string) => {
    if (!id) {
      await send({ type: 'setContactsDb', dataSourceId: '' });
      setStatus(null);
      onSaved();
      return;
    }
    setStatus({ kind: 'busy', text: 'Checking its columns…' });
    try {
      const schema = await send({ type: 'setContactsDb', dataSourceId: id });
      const link = schema && contactColumns(schema, activeDb).application;
      setStatus(
        link
          ? { kind: 'ok', text: `Linked to your tracker through “${link.trim()}”.` }
          : {
              kind: 'error',
              text: 'This database has no relation column to your tracker, so contacts won’t be linked to the job. Add one in Notion, then choose it again.',
            },
      );
      onSaved();
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message });
    }
  };

  const notTrackers = (list: NotionItem[]) =>
    list.filter((d) => !databases.some((t) => t.dataSourceId === d.id));

  const findExisting = async () => {
    setStatus({ kind: 'busy', text: 'Looking in Notion…' });
    try {
      const list = await send({ type: 'listDatabases' });
      // Filled in right away, so the list doesn't open empty.
      flushSync(() => {
        setDbs(list);
        setStatus(null);
      });
      select.current?.focus();
      if (contactsDb) return;
      const found = findContactsDb(notTrackers(list), existing?.trackerSchema ?? null);
      if (found) await choose(found.id);
      // Opens the list. Browsers allow it only shortly after a click, and it's fine if not.
      else if (notTrackers(list).length) select.current?.showPicker?.();
    } catch (err) {
      if (!(err instanceof DOMException))
        setStatus({ kind: 'error', text: (err as Error).message });
    }
  };

  const tracker = activeTracker(settings);
  const choices = existing
    ? linkedFirst(notTrackers(dbs), existing.trackerSchema).sorted
    : notTrackers(dbs);
  return (
    <>
      <label className="field">
        <span className="label">Contacts database</span>
        <select
          ref={select}
          aria-label="Contacts database"
          value={contactsDb}
          disabled={!notionToken}
          onChange={(e) => void choose(e.target.value)}
        >
          <option value="">{existing ? 'Choose a database' : 'Not used'}</option>
          {contactsDb && !choices.some((d) => d.id === contactsDb) && (
            <option value={contactsDb}>Current database</option>
          )}
          {choices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title}
            </option>
          ))}
        </select>
      </label>
      {status && (
        <p className={`status ${status.kind}`} role="status">
          {status.text}
        </p>
      )}
      <ShareHint what="database" onRefresh={() => void load()} />
      {notionToken && tracker && !contactsDb && !existing && (
        <ContactsCreate
          tracker={tracker.title || 'your tracker'}
          onCreated={() => {
            setStatus({ kind: 'ok', text: contactsCreated });
            void load();
            onSaved();
          }}
        />
      )}
    </>
  );
}
