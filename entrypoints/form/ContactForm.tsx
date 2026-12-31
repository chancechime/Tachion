import { useEffect, useMemo, useState } from 'react';
import {
  applySentOn,
  applyStatus,
  cleanProfileUrl,
  contactColumns,
  contactFromText,
  DEFAULT_CONTACT_STATUS,
  EMPTY_CONTACT,
  validateContact,
  type ContactKey,
  type ContactValues,
} from '@/lib/contacts';
import { today } from '@/lib/dates';
import { send } from '@/lib/messages';
import type { CreatedPage } from '@/lib/notion';
import { matchOption, type NormalizedSchema } from '@/lib/schema';
import {
  deleteContactDraft,
  getCachedSchema,
  getContactDraft,
  saveContactDraft,
} from '@/lib/storage';
import { Field, Select } from './controls';

/** The logged job a contact belongs to. */
export interface JobRef {
  id: string;
  company: string;
  role: string;
  /** What the job's Contact field says; the contact starts from it. */
  contact: string;
}

const TEXT_FIELDS: [ContactKey, string, string][] = [
  ['jobTitle', 'Job title', ''],
  ['company', 'Company', ''],
  ['linkedin', 'LinkedIn', 'Link, or its ending: anaruiz'],
  ['email', 'Email', ''],
];

/**
 * Adds a person to the contacts database, linked to a logged job. Starts from what the job's
 * Contact field says; the rest is typed by hand.
 */
export function ContactForm({
  job,
  contactsDb,
  trackerId,
  onSaved,
  onBack,
}: {
  job: JobRef;
  contactsDb: string;
  trackerId: string;
  onSaved: () => void;
  onBack: () => void;
}) {
  const [schema, setSchema] = useState<NormalizedSchema | null>(null);
  const [values, setValues] = useState<ContactValues | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CreatedPage | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      const draft = await getContactDraft(job.id).catch(() => null);
      const cached = await getCachedSchema(contactsDb);
      // Needs the columns, to know the Type options.
      const start = (s: NormalizedSchema | null) => {
        const col = s && contactColumns(s, trackerId).type;
        const known = contactFromText(job.contact, col ? s.properties[col]?.options : []);
        // A draft comes back exactly as it was left: it may be about someone else.
        setValues(draft ?? { ...EMPTY_CONTACT, company: job.company, ...known });
      };
      if (cached) {
        setSchema(cached);
        start(cached);
      }
      try {
        const fresh = await send({ type: 'getContactsSchema' });
        setSchema(fresh);
        if (!cached) start(fresh);
      } catch (err) {
        setError((err as Error).message);
        if (!cached) start(null);
      }
    })();
  }, [job, contactsDb, trackerId]);

  const cols = useMemo(
    () => (schema ? contactColumns(schema, trackerId) : {}),
    [schema, trackerId],
  );
  const options = (key: ContactKey) => (cols[key] && schema?.properties[cols[key]]?.options) || [];
  const startStatus = matchOption(options('status'), DEFAULT_CONTACT_STATUS) ?? '';

  if (!values || (!schema && !error)) return <p className="muted center">Loading…</p>;

  /** Applies an edit and keeps it, so the popup can close while a profile link is copied. */
  const change = (next: ContactValues) => {
    setValues(next);
    void saveContactDraft(job.id, next).catch(() => {});
  };
  const status = values.status || startStatus;

  const save = async () => {
    if (saving) return;
    const problem = validateContact(values);
    // Shown as it will be saved, also when ⌘↵ is pressed inside the box.
    const linkedin = cleanProfileUrl(values.linkedin) ?? values.linkedin;
    if (linkedin !== values.linkedin) change({ ...values, linkedin });
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setSaving(true);
    try {
      const page = await send({
        type: 'createContact',
        values: { ...values, linkedin, status },
        applicationId: job.id,
        trackerId,
      });
      await deleteContactDraft(job.id).catch(() => {});
      setSaved(page);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (saved) {
    return (
      <div className="panel success" role="status">
        <h2>Contact saved</h2>
        <p>
          {values.name.trim()}
          {job.company ? ` · ${job.company}` : ''}
        </p>
        <div className="row">
          <a className="button primary" href={saved.url} target="_blank" rel="noreferrer">
            Open in Notion
          </a>
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setValues({ ...EMPTY_CONTACT, company: job.company });
              setSaved(null);
            }}
          >
            Add another
          </button>
          <button type="button" className="ghost" onClick={onBack}>
            Done
          </button>
        </div>
      </div>
    );
  }

  const select = (key: 'type' | 'status', label: string, value: string) =>
    cols[key] && (
      <Field label={label}>
        <Select
          label={label}
          options={options(key)}
          value={value}
          onChange={(v) =>
            change(key === 'status' ? applyStatus(values, v, today()) : { ...values, type: v })
          }
          allowNew={schema?.properties[cols[key]]?.type === 'select'}
        />
      </Field>
    );

  return (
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
          // As in the job form: only ⌘/Ctrl+Enter saves.
          e.preventDefault();
        }
      }}
    >
      <div className="link-line">
        Contact for {[job.company, job.role.trim()].filter(Boolean).join(' · ') || 'this job'}
      </div>
      <Field label="Name" className="title">
        <input
          aria-label="Name"
          placeholder="Name"
          autoFocus
          value={values.name}
          onChange={(e) => change({ ...values, name: e.target.value })}
        />
      </Field>
      {schema && !cols.application && (
        <div className="note warn">
          Your contacts database has no relation column to this tracker, so this contact won’t be
          linked to the job.
        </div>
      )}
      {cols.application && <p className="muted small">Linked to this job</p>}
      <div className="fields">
        {TEXT_FIELDS.filter(([key]) => cols[key]).map(([key, label, placeholder]) => (
          <Field key={key} label={label} wide={key === 'linkedin'}>
            <input
              aria-label={label}
              placeholder={placeholder}
              value={values[key]}
              onChange={(e) => change({ ...values, [key]: e.target.value })}
              onBlur={() => {
                const full = key === 'linkedin' && cleanProfileUrl(values.linkedin);
                if (full && full !== values.linkedin) change({ ...values, linkedin: full });
              }}
            />
          </Field>
        ))}
        {select('type', 'Type', values.type)}
        {select('status', 'Status', status)}
        {cols.sentOn && (
          <Field label="Sent on">
            <input
              type="date"
              aria-label="Sent on"
              value={values.sentOn}
              onChange={(e) => change(applySentOn(values, e.target.value))}
            />
          </Field>
        )}
        {cols.followUp && (
          <Field label="Follow up on">
            <input
              type="date"
              aria-label="Follow up on"
              value={values.followUp}
              onChange={(e) => change({ ...values, followUp: e.target.value })}
            />
          </Field>
        )}
      </div>
      {error && (
        <div className="note error" role="alert">
          {error}
        </div>
      )}
      <footer className="actions">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            void deleteContactDraft(job.id).catch(() => {});
            onBack();
          }}
        >
          Back
        </button>
        <button type="submit" className="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save contact'}
        </button>
      </footer>
    </form>
  );
}
