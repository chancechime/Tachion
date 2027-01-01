import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { AppliedCardToggle } from '@/components/AppliedSettings';
import { ContactsCreate, contactsCreated } from '@/components/ContactsCreate';
import { ContactsPicker } from '@/components/ContactsPicker';
import { ClaudeKeyField } from '@/components/ClaudeKeyField';
import { FieldMapEditor } from '@/components/FieldMapEditor';
import { PlacesPicker } from '@/components/PlacesPicker';
import { ShortcutInfo } from '@/components/ShortcutInfo';
import { TokenField } from '@/components/TokenField';
import { TokenGuide } from '@/components/TokenGuide';
import { TrackerDefaults } from '@/components/TrackerDefaults';
import { TrackerPicker } from '@/components/TrackerPicker';
import { markSvg } from '@/lib/brand';
import { mapProblems, resolveMap } from '@/lib/fields';
import type { NormalizedSchema } from '@/lib/schema';
import {
  activeTracker,
  getCachedSchema,
  getSettings,
  saveSettings,
  updateTracker,
  type DisplayMode,
  type Settings,
  type TrackerDb,
} from '@/lib/storage';

/** Static SVG from lib/brand (no user data). */
const MARK_40 = markSvg(40);

const STEPS = ['Connect Notion', 'Choose a tracker', 'Match fields', 'Defaults', 'Places', 'Done'];

/**
 * First-run setup, opened on install (and from options): token, database, field matches,
 * defaults. Everything is saved as you go, so closing the tab midway loses nothing.
 */
export function App() {
  const [step, setStep] = useState(0);
  /** Places checked on the Places step but not added to Notion, and whether that was said. */
  const [pending, setPending] = useState(0);
  const [warned, setWarned] = useState(false);
  const [peopleCreated, setPeopleCreated] = useState(false);
  /** Choosing a contacts database they already have. */
  const [peopleHave, setPeopleHave] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [schema, setSchema] = useState<NormalizedSchema | null>(null);

  const refresh = async () => {
    const s = await getSettings();
    setSettings(s);
    const db = activeTracker(s);
    setSchema(db ? await getCachedSchema(db.dataSourceId) : null);
    return s;
  };

  useEffect(() => {
    void refresh();
  }, []);

  if (!settings) return null;
  const db = activeTracker(settings);
  const map = resolveMap(db?.map, schema);
  const problems = schema ? mapProblems(map, schema) : [];

  const patchDb = async (patch: Partial<TrackerDb>) => {
    if (!db) return;
    const id = db.dataSourceId;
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
  };

  const canNext = [!!settings.notionToken, !!db, problems.length === 0 && !!schema, true, true][
    step
  ];

  return (
    <main className="options setup">
      <header className="brand-head">
        <span dangerouslySetInnerHTML={{ __html: MARK_40 }} />
        <div>
          <h1>Set up Tachion</h1>
          <p className="muted">
            A few steps to log job applications into your own Notion database. Your token and
            settings stay in this browser.
          </p>
        </div>
      </header>

      <ol className="steps" aria-label="Setup steps">
        {STEPS.map((name, i) => (
          <li
            key={name}
            className={i < step ? 'done' : i === step ? 'current' : ''}
            aria-current={i === step ? 'step' : undefined}
          >
            <span className="step-num">{i + 1}</span>
            <span className="step-name">{name}</span>
          </li>
        ))}
      </ol>

      <section aria-labelledby="step-title">
        <h2 className="step-title" id="step-title">
          {STEPS[step]}
        </h2>

        {step === 0 && (
          <>
            <TokenGuide />
            <TokenField
              initial={settings.notionToken}
              onVerified={() => {
                // A good token is all this step needs: go on to the tracker.
                void refresh().then(() => setStep(1));
              }}
            />
          </>
        )}

        {step === 1 && (
          <>
            <p className="muted">
              Use a database you already track applications in, or let Tachion create one.
              {settings.tokenKind === 'connection' &&
                ' Notion only shows Tachion what you share with it (••• → Connections).'}
            </p>
            {db && (
              <p className="status ok" role="status">
                Using “{db.title || 'database'}”. Pick another below to change it.
              </p>
            )}
            <TrackerPicker
              known={settings.databases.map((d) => d.dataSourceId)}
              onAdded={() => {
                // Connecting a database is the step's action: go on to the field matches.
                void refresh().then(() => setStep(2));
              }}
            />
          </>
        )}

        {step === 2 && db && (
          <>
            <p className="muted">
              Tachion guessed which column each field goes to in “{db.title || 'your database'}”.
              Check the matches, set unused fields to “Not used”, and drag the dots to order the
              form.
            </p>
            {!schema && <p className="muted">Reading the database…</p>}
            <FieldMapEditor
              schema={schema}
              map={map}
              order={db.fieldOrder}
              hidden={db.hidden}
              onChange={({ map: m, order, hidden }) =>
                void patchDb({ map: m, fieldOrder: order, hidden })
              }
            />
          </>
        )}

        {step === 3 && db && (
          <>
            <p className="muted">What a new entry starts with. You can change these in options.</p>
            <TrackerDefaults db={db} schema={schema} map={map} onChange={(p) => void patchDb(p)} />
            <label className="field">
              <span className="label">Follow-up after (days)</span>
              <input
                type="number"
                min={0}
                max={90}
                value={settings.followUpDays}
                onChange={(e) => {
                  const n = Math.max(0, Math.min(90, Math.round(Number(e.target.value) || 0)));
                  void saveSettings({ followUpDays: n }).then(setSettings);
                }}
              />
            </label>
            <div className="radio-list" role="radiogroup" aria-label="Display mode">
              {(
                [
                  ['popup', 'Popup', 'The form opens from the toolbar icon.'],
                  ['split', 'Split', 'The form opens beside the posting.'],
                ] as [DisplayMode, string, string][]
              ).map(([mode, title, desc]) => (
                <label key={mode} className="radio">
                  <input
                    type="radio"
                    name="mode"
                    checked={settings.mode === mode}
                    onChange={() => void saveSettings({ mode }).then(setSettings)}
                  />
                  <span>
                    <strong>{title}</strong>
                    <span className="muted small block">{desc}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="radio">
              <input
                type="checkbox"
                checked={settings.showBubble}
                onChange={(e) =>
                  void saveSettings({ showBubble: e.target.checked }).then(setSettings)
                }
              />
              <span>
                <strong>Show the Tachion circle on job postings</strong>
                <span className="muted small block">
                  On Greenhouse, Lever, Ashby, Workday, LinkedIn Jobs, Indeed and other job sites.
                </span>
              </span>
            </label>
            <AppliedCardToggle
              settings={settings}
              onChange={(patch) => void saveSettings(patch).then(setSettings)}
            />
          </>
        )}

        {step === 4 && db && (
          <>
            <p className="muted">
              Optional. Check where you’re looking, and Tachion suggests those cities first and
              recognizes those states and countries in postings. You can also add places to your
              tracker now. Any other city still works, and you can change this in options.
            </p>
            <PlacesPicker
              states={settings.states}
              onStates={(states) => {
                setSettings((s) => (s ? { ...s, states } : s));
                void saveSettings({ states });
              }}
              db={db}
              schema={schema}
              onAdded={setSchema}
              onPending={setPending}
            />
            {warned && pending > 0 && (
              <p className="status error" role="alert">
                You checked {pending} {pending === 1 ? 'place' : 'places'} but haven’t added{' '}
                {pending === 1 ? 'it' : 'them'} to Notion. Add {pending === 1 ? 'it' : 'them'}{' '}
                above, or press Finish again to skip.
              </p>
            )}
          </>
        )}

        {step === 5 && (
          <>
            <p>
              You’re set. Open any job posting and click the Tachion icon in the toolbar, or the
              circle on job sites. Nothing is saved to Notion until you press Save.
            </p>
            <h3>Good to know</h3>
            <ul className="how">
              <li>
                <strong>Edit layout</strong>, under the last field of the form, moves, resizes and
                hides fields.
              </li>
              <li>
                <strong>Find jobs</strong> opens when you click the icon on Google or a new tab. It
                searches many job sites at once.
              </li>
              <li>
                In <strong>Notes</strong>, press Tab or click to accept the gray suggestion.
              </li>
            </ul>
            <ShortcutInfo />
            <div className="optional-box">
              <h3>Optional: keep track of people</h3>
              <p className="muted small">
                After saving a job you can add recruiters, referrals and others to contact about it,
                with a reminder date to follow up. Used Tachion before? Pick the database you had.
              </p>
              {peopleHave ? (
                <>
                  <ContactsPicker
                    settings={settings}
                    existing={{ trackerSchema: schema }}
                    onSaved={() => void refresh()}
                  />
                  {!settings.contactsDb && (
                    <div className="inline">
                      <button type="button" className="ghost" onClick={() => setPeopleHave(false)}>
                        Create one instead
                      </button>
                    </div>
                  )}
                </>
              ) : settings.contactsDb ? (
                <>
                  <p className="status ok" role="status">
                    {peopleCreated ? contactsCreated : 'Your contacts database is set.'}
                  </p>
                  <div className="inline">
                    <button type="button" className="ghost" onClick={() => setPeopleHave(true)}>
                      Change it
                    </button>
                  </div>
                </>
              ) : (
                <ContactsCreate
                  tracker={db?.title || 'your tracker'}
                  onHaveOne={() => setPeopleHave(true)}
                  onCreated={() => {
                    setPeopleCreated(true);
                    void refresh();
                  }}
                />
              )}
            </div>
            <div className="optional-box">
              <h3>Optional: let Claude fill the gaps (experimental)</h3>
              <p className="muted small">
                This is a work in progress and hasn’t been tested on real postings yet, so check
                what it fills in. Many postings hide the company, city or pay in the text. With an
                Anthropic API key, Claude reads the posting when the form opens and suggests those
                fields, a resume version and short notes. Each field it fills gets a small sparkle,
                and nothing is saved until you press Save. Each posting is one small request billed
                to your Anthropic account (well under a cent with the default model). Create a key
                at{' '}
                <a
                  href="https://platform.claude.com/settings/keys"
                  target="_blank"
                  rel="noreferrer"
                >
                  platform.claude.com
                </a>
                ; it stays in this browser and is only sent to Anthropic.
              </p>
              <ClaudeKeyField initial={settings.anthropicKey} onSaved={() => void refresh()} />
            </div>
            <div className="inline">
              <button type="button" className="primary" onClick={() => window.close()}>
                Close setup
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() => void browser.runtime.openOptionsPage()}
              >
                Open options
              </button>
            </div>
          </>
        )}

        {step < 5 && (
          <div className="nav">
            <button
              type="button"
              className="ghost"
              disabled={step === 0}
              onClick={() => setStep((s) => s - 1)}
            >
              Back
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canNext}
              onClick={() => {
                if (step === 4 && pending > 0 && !warned) {
                  setWarned(true);
                  return;
                }
                setWarned(false);
                setStep((s) => s + 1);
                void refresh();
              }}
            >
              {step === 4 ? 'Finish' : 'Next'}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
