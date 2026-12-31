import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { AppliedSettings } from '@/components/AppliedSettings';
import { ContactsPicker } from '@/components/ContactsPicker';
import { FieldMapEditor } from '@/components/FieldMapEditor';
import { PlacesPicker } from '@/components/PlacesPicker';
import { ShortcutInfo } from '@/components/ShortcutInfo';
import { SortableList } from '@/components/Sortable';
import { TokenField } from '@/components/TokenField';
import { TrackerDefaults } from '@/components/TrackerDefaults';
import { TrackerPicker } from '@/components/TrackerPicker';
import { markSvg } from '@/lib/brand';
import { DEFAULT_CLAUDE_MODEL } from '@/lib/claude';
import { resolveMap } from '@/lib/fields';
import { send } from '@/lib/messages';
import type { NormalizedSchema } from '@/lib/schema';
import {
  activeTracker,
  getCachedSchema,
  getSettings,
  removeCachedSchema,
  saveSettings,
  updateSettings,
  updateTracker,
  type DisplayMode,
  type SplitStyle,
  type Settings,
  type TrackerDb,
} from '@/lib/storage';

/** Static SVG from lib/brand (no user data). */
const MARK_40 = markSvg(40);

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  /** Database whose fields and defaults are open for editing. */
  const [editing, setEditing] = useState('');
  const [schema, setSchema] = useState<NormalizedSchema | null>(null);
  const [schemaError, setSchemaError] = useState('');
  const [adding, setAdding] = useState(false);
  /** Columns of the default database, for Places. */
  const [placesSchema, setPlacesSchema] = useState<NormalizedSchema | null>(null);

  const flash = () => {
    setSavedNote('Saved');
    setTimeout(() => setSavedNote(''), 1200);
  };

  /** Opens a database's editor: cached schema first, then a fresh read (which also matches fields). */
  const openEditor = useCallback(async (id: string) => {
    setEditing(id);
    setSchemaError('');
    setSchema(await getCachedSchema(id));
    try {
      const fresh = await send({ type: 'getSchema', dataSourceId: id });
      setSchema(fresh);
      setSettings(await getSettings());
    } catch (err) {
      setSchemaError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void getSettings().then((s) => {
      setSettings(s);
      if (s.activeDb) void openEditor(s.activeDb);
    });
  }, [openEditor]);

  // The editor reads the open database fresh; use that when it's the default one.
  const activeId = settings?.activeDb ?? '';
  useEffect(() => {
    if (schema?.dataSourceId === activeId) setPlacesSchema(schema);
    else void getCachedSchema(activeId).then(setPlacesSchema);
  }, [activeId, schema]);

  if (!settings) return null;

  const update = async (patch: Partial<Settings>) => {
    setSettings(await saveSettings(patch));
    flash();
  };

  const patchDb = async (id: string, patch: Partial<TrackerDb>) => {
    // Show the change right away (controlled inputs would otherwise snap back until it's stored).
    setSettings((s) =>
      s
        ? {
            ...s,
            databases: s.databases.map((d) => (d.dataSourceId === id ? { ...d, ...patch } : d)),
          }
        : s,
    );
    setSettings(await updateTracker(id, patch));
    flash();
  };

  const removeDb = async (id: string) => {
    const db = settings.databases.find((d) => d.dataSourceId === id);
    if (
      !window.confirm(
        `Remove “${db?.title || 'this database'}” from Tachion? Nothing in Notion changes.`,
      )
    )
      return;
    const next = await updateSettings((s) => ({
      ...s,
      databases: s.databases.filter((d) => d.dataSourceId !== id),
    }));
    await removeCachedSchema(id);
    setSettings(next);
    if (editing === id) {
      setEditing('');
      setSchema(null);
      if (next.activeDb) void openEditor(next.activeDb);
    }
  };

  const placesDb = activeTracker(settings);

  const editingDb = settings.databases.find((d) => d.dataSourceId === editing);
  const editingMap = resolveMap(editingDb?.map, schema);

  return (
    <main className="options">
      <header className="brand-head">
        <span dangerouslySetInnerHTML={{ __html: MARK_40 }} />
        <div>
          <h1>Tachion</h1>
          <p className="muted">
            Quick-note every job application to your Notion tracker. Settings stay in this browser.{' '}
            <button
              type="button"
              className="link-button"
              onClick={() =>
                void browser.tabs.create({ url: browser.runtime.getURL('/setup.html') })
              }
            >
              Run setup again
            </button>
          </p>
        </div>
      </header>

      <section>
        <h2>Notion</h2>
        <TokenField
          initial={settings.notionToken}
          onVerified={() => void getSettings().then(setSettings)}
        />
        <p className="muted small">
          Create an internal integration at notion.so/profile/integrations, then share your tracker
          (or a page to create one in) with it: ••• → Connections.
        </p>
      </section>

      <section>
        <h2>Databases</h2>
        {settings.databases.length === 0 ? (
          <p className="muted">No database yet. Add one below.</p>
        ) : (
          <>
            <p className="muted small">
              The form logs to the default; switch it from the form’s header. Drag the dots to set
              the order of the form’s list.
            </p>
            <SortableList
              label="Databases"
              items={settings.databases}
              itemKey={(d) => d.dataSourceId}
              itemLabel={(d) => d.title || 'Untitled database'}
              onReorder={(databases) => void update({ databases })}
              renderItem={(d) => (
                <div className={`db-row${editing === d.dataSourceId ? ' open' : ''}`}>
                  <label className="db-default" title="Default database">
                    <input
                      type="radio"
                      name="activeDb"
                      aria-label={`Use ${d.title || 'this database'} by default`}
                      checked={settings.activeDb === d.dataSourceId}
                      onChange={() => void update({ activeDb: d.dataSourceId })}
                    />
                    <span className="db-title">{d.title || 'Untitled database'}</span>
                    {settings.activeDb === d.dataSourceId && (
                      <span className="muted small">Default</span>
                    )}
                  </label>
                  <button
                    type="button"
                    className="ghost small-button"
                    aria-expanded={editing === d.dataSourceId}
                    onClick={() =>
                      editing === d.dataSourceId ? setEditing('') : void openEditor(d.dataSourceId)
                    }
                  >
                    {editing === d.dataSourceId ? 'Close' : 'Fields'}
                  </button>
                  <button
                    type="button"
                    className="ghost small-button"
                    onClick={() => void removeDb(d.dataSourceId)}
                  >
                    Remove
                  </button>
                </div>
              )}
            />
          </>
        )}

        {editingDb && (
          <div className="db-editor">
            <h3>Fields in “{editingDb.title || 'database'}”</h3>
            {schemaError && <div className="note warn">{schemaError}</div>}
            <FieldMapEditor
              schema={schema}
              map={editingMap}
              order={editingDb.fieldOrder}
              hidden={editingDb.hidden}
              onChange={({ map, order, hidden }) =>
                void patchDb(editingDb.dataSourceId, { map, fieldOrder: order, hidden })
              }
            />
            <h3>Defaults</h3>
            <TrackerDefaults
              db={editingDb}
              schema={schema}
              map={editingMap}
              onChange={(p) => void patchDb(editingDb.dataSourceId, p)}
            />
          </div>
        )}

        {adding || settings.databases.length === 0 ? (
          <div className="db-add">
            <h3>Add a database</h3>
            {settings.notionToken ? (
              <TrackerPicker
                known={settings.databases.map((d) => d.dataSourceId)}
                onAdded={(db) => {
                  setAdding(false);
                  void getSettings().then(setSettings);
                  void openEditor(db.dataSourceId);
                }}
              />
            ) : (
              <p className="muted">Check your token above first.</p>
            )}
          </div>
        ) : (
          <div className="inline">
            <button type="button" className="ghost" onClick={() => setAdding(true)}>
              Add a database
            </button>
          </div>
        )}
      </section>

      <section>
        <h2>Places</h2>
        <p className="muted small">
          Check the states you’re looking in: the form suggests their cities first and recognizes
          those states in postings. Unchecking one only stops that; nothing is removed from Notion.
          {placesDb && ` Places are added to “${placesDb.title || 'your default database'}”.`}
        </p>
        {placesDb ? (
          <PlacesPicker
            key={placesDb.dataSourceId}
            states={settings.states}
            onStates={(states) => {
              setSettings((s) => (s ? { ...s, states } : s));
              void update({ states });
            }}
            db={placesDb}
            schema={placesSchema}
            onAdded={(fresh) => {
              setPlacesSchema(fresh);
              if (editing === fresh.dataSourceId) setSchema(fresh);
            }}
          />
        ) : (
          <p className="muted">Add a database first.</p>
        )}
      </section>

      <section>
        <h2>Outreach</h2>
        <p className="muted small">
          Optional. After you save a job, add the people to contact about it. You type or paste
          their details; Tachion never reads LinkedIn profiles.
        </p>
        <ContactsPicker
          settings={settings}
          onSaved={() => void getSettings().then(setSettings).then(flash)}
        />
      </section>

      <section>
        <h2>Claude (experimental)</h2>
        <p className="muted small">
          Optional, and still a work in progress: it hasn’t been tested on real postings yet. Claude
          reads the posting to fill in missing fields, suggest a resume and write Notes. You review
          everything before saving. Each posting is one small request billed to your Anthropic
          account.
        </p>
        <label className="field">
          <span className="label">Anthropic API key</span>
          <div className="inline">
            <input
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-ant-…"
              value={settings.anthropicKey}
              onChange={(e) => void update({ anthropicKey: e.target.value.trim() })}
            />
            <button type="button" className="ghost" onClick={() => setShowKey((s) => !s)}>
              {showKey ? 'Hide' : 'Show'}
            </button>
          </div>
        </label>
        <label className="radio">
          <input
            type="checkbox"
            checked={settings.claudeAuto}
            onChange={(e) => void update({ claudeAuto: e.target.checked })}
          />
          <span>
            <strong>Ask Claude automatically when the form opens</strong>
            <span className="muted small block">
              Off: Claude only runs when you press “Fill with Claude” in the form.
            </span>
          </span>
        </label>
        <label className="field">
          <span className="label">Model</span>
          <input
            spellCheck={false}
            placeholder={DEFAULT_CLAUDE_MODEL}
            value={settings.claudeModel}
            onChange={(e) => void update({ claudeModel: e.target.value.trim() })}
          />
        </label>
      </section>

      <section>
        <h2>Display</h2>
        <div className="radio-list" role="radiogroup" aria-label="Display mode">
          {(
            [
              ['popup', 'Popup', 'The form opens in the toolbar popup.'],
              [
                'split',
                'Split window',
                'The form opens beside the posting in Chrome’s built-in Split View (50/50; drag the divider to resize). On browsers without it, your window moves to the left 2/3 of the screen and the form opens on the right 1/3, restored on save or close.',
              ],
            ] as [DisplayMode, string, string][]
          ).map(([mode, title, desc]) => (
            <label key={mode} className="radio">
              <input
                type="radio"
                name="mode"
                checked={settings.mode === mode}
                onChange={() => void update({ mode })}
              />
              <span>
                <strong>{title}</strong>
                <span className="muted small block">{desc}</span>
              </span>
            </label>
          ))}
        </div>
        {settings.mode === 'split' && (
          <div className="radio-list" role="radiogroup" aria-label="Split style">
            {(
              [
                [
                  'native',
                  'Built-in split',
                  'Uses the browser’s own Split View. Works in Chrome 155+.',
                ],
                [
                  'window',
                  'Window split',
                  'Resizes your window and opens the form beside it. Use this in Dia, which accepts the built-in split but doesn’t show it.',
                ],
              ] as [SplitStyle, string, string][]
            ).map(([style, title, desc]) => (
              <label key={style} className="radio">
                <input
                  type="radio"
                  name="splitStyle"
                  checked={settings.splitStyle === style}
                  onChange={() => void update({ splitStyle: style })}
                />
                <span>
                  <strong>{title}</strong>
                  <span className="muted small block">{desc}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <ShortcutInfo />
      </section>

      <section>
        <h2>Job sites</h2>
        <label className="radio">
          <input
            type="checkbox"
            checked={settings.showBubble}
            onChange={(e) => void update({ showBubble: e.target.checked })}
          />
          <span>
            <strong>Show the Tachion circle on job postings</strong>
            <span className="muted small block">
              A small circle in the bottom-right corner of Greenhouse, Workday, Lever, Ashby,
              LinkedIn Jobs, Indeed and other job sites. Click it to log the posting in a panel on
              the page; hover and press × to hide it on that page.
            </span>
          </span>
        </label>
        <AppliedSettings settings={settings} onChange={(patch) => void update(patch)} />
      </section>

      <section>
        <h2>Follow-up</h2>
        <label className="field">
          <span className="label">Follow-up after (days)</span>
          <input
            type="number"
            min={0}
            max={90}
            value={settings.followUpDays}
            onChange={(e) => {
              const n = Math.max(0, Math.min(90, Math.round(Number(e.target.value) || 0)));
              void update({ followUpDays: n });
            }}
          />
        </label>
        <p className="muted small">
          Stage, Tier and Resume defaults are set per database (Fields, above). Resume defaults to
          the one you used last.
        </p>
      </section>
      {savedNote && <div className="toast">{savedNote}</div>}
    </main>
  );
}
