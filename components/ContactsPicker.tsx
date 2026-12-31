import { useEffect, useState } from 'react';
import { contactColumns } from '@/lib/contacts';
import { send } from '@/lib/messages';
import type { NotionItem } from '@/lib/notion';
import { activeTracker, type Settings } from '@/lib/storage';
import { ContactsCreate, contactsCreated } from './ContactsCreate';

/** Chooses the database people are saved to, and says how it links to the trackers. */
export function ContactsPicker({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [dbs, setDbs] = useState<NotionItem[]>([]);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error' | 'busy'; text: string } | null>(
    null,
  );
  const { contactsDb, notionToken, databases, activeDb } = settings;

  const load = () =>
    send({ type: 'listDatabases' }).then(setDbs, (err: Error) =>
      setStatus({ kind: 'error', text: err.message }),
    );
  useEffect(() => {
    if (notionToken) void load();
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

  const tracker = activeTracker(settings);
  const choices = dbs.filter((d) => !databases.some((t) => t.dataSourceId === d.id));
  return (
    <>
      <label className="field">
        <span className="label">Contacts database</span>
        <select
          aria-label="Contacts database"
          value={contactsDb}
          disabled={!notionToken}
          onChange={(e) => void choose(e.target.value)}
        >
          <option value="">Not used</option>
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
      <p className="muted small">
        Don’t see it? In Notion, open the database, click ••• → Connections and add your
        integration, then{' '}
        <button type="button" className="link-button" onClick={() => void load()}>
          refresh
        </button>
        .
      </p>
      {notionToken && tracker && !contactsDb && (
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
