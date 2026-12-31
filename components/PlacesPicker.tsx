import { useEffect, useState } from 'react';
import { loadCityList } from '@/lib/cities';
import { isColumnGone, locationOptions, resolveMap } from '@/lib/fields';
import { send } from '@/lib/messages';
import { hasPlace, stateCities, stateName, type CityList } from '@/lib/places';
import { STATES } from '@/lib/regions';
import type { NormalizedSchema } from '@/lib/schema';
import type { TrackerDb } from '@/lib/storage';

const FIRST_CITIES = 12;
const CODES = Object.keys(STATES).sort((a, b) => STATES[a]!.localeCompare(STATES[b]!));
const plural = (n: number) => `${n} ${n === 1 ? 'place' : 'places'}`;

/**
 * "Where are you looking?": the states to favor (kept in this browser), and under each one the
 * places to add to the tracker's City column. Nothing reaches Notion until the button is pressed.
 */
export function PlacesPicker({
  states,
  onStates,
  db,
  schema,
  onAdded,
  onPending,
}: {
  states: string[];
  onStates: (states: string[]) => void;
  db: TrackerDb;
  schema: NormalizedSchema | null;
  onAdded: (schema: NormalizedSchema) => void;
  /** How many checked places haven't been added yet. */
  onPending?: (count: number) => void;
}) {
  // Open to start with when nothing is chosen; it doesn't fold while you're checking states.
  const [startOpen] = useState(states.length === 0);
  const [list, setList] = useState<CityList>();
  const [picked, setPicked] = useState<string[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void loadCityList().then(setList);
  }, []);

  const map = resolveMap(db.map, schema);
  const column = map.city && !isColumnGone(schema, map, 'city') ? map.city : undefined;
  const takesOptions = !!column && schema?.properties[column]?.type !== 'rich_text';
  const options = locationOptions(schema, map).cities;
  // Only what's still on screen and not in Notion yet.
  const offered = new Set(
    states.flatMap((s) => [stateName(s), ...(list ? stateCities(list, s) : [])]),
  );
  const pending = picked.filter((p) => offered.has(p) && !hasPlace(options, p));
  const count = takesOptions ? pending.length : 0;
  useEffect(() => onPending?.(count), [count, onPending]);

  const toggle = (items: string[], item: string) =>
    items.includes(item) ? items.filter((i) => i !== item) : [...items, item];

  const add = async () => {
    setBusy(true);
    setResult(null);
    try {
      const fresh = await send({
        type: 'addPlaces',
        places: pending,
        dataSourceId: db.dataSourceId,
      });
      onAdded(fresh);
      setPicked([]);
      setResult({ ok: true, text: `Added ${plural(pending.length)} to Notion.` });
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    }
    setBusy(false);
  };

  const place = (name: string, label = name) => {
    const there = hasPlace(options, name);
    return (
      <label key={name} className={`place${there ? ' there' : ''}`}>
        <input
          type="checkbox"
          checked={there || picked.includes(name)}
          disabled={there || busy}
          onChange={() => {
            setResult(null);
            setPicked((p) => toggle(p, name));
          }}
        />
        <span>
          {label}
          {there && <span className="muted small"> in Notion</span>}
        </span>
      </label>
    );
  };

  return (
    <div className="places">
      <details open={startOpen}>
        <summary>
          <strong>States</strong>{' '}
          <span className="muted small">
            {states.length ? states.map(stateName).join(', ') : 'None chosen'}
          </span>
        </summary>
        <div className="place-grid" role="group" aria-label="States">
          {CODES.map((code) => (
            <label key={code} className="place">
              <input
                type="checkbox"
                checked={states.includes(code)}
                onChange={() => onStates(toggle(states, code))}
              />
              <span>{code === 'DC' ? 'Washington, DC' : STATES[code]}</span>
            </label>
          ))}
        </div>
      </details>

      {states.length > 0 && !takesOptions && (
        <p className="muted small">
          {column
            ? 'Your City column is plain text, so there’s nothing to add to Notion. These states still improve what the form suggests.'
            : 'City isn’t matched to a column in this database, so there’s nothing to add to Notion.'}
        </p>
      )}

      {takesOptions &&
        states.map((code) => {
          const cities = list ? stateCities(list, code) : [];
          const shown = all.includes(code) ? cities : cities.slice(0, FIRST_CITIES);
          const name = stateName(code);
          return (
            <div key={code} className="place-state" role="group" aria-label={`Places in ${name}`}>
              <h3>{name}</h3>
              <div className="place-grid">
                {place(name, code === 'DC' ? 'DC' : `${name} (whole state)`)}
                {shown.map((c) => place(c))}
              </div>
              {cities.length > shown.length && (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setAll((a) => [...a, code])}
                >
                  Show all {cities.length} cities in {name}
                </button>
              )}
            </div>
          );
        })}

      {takesOptions && states.length > 0 && (
        <div className="inline">
          <button
            type="button"
            className="primary"
            disabled={busy || !pending.length}
            onClick={() => void add()}
          >
            {pending.length ? `Add ${plural(pending.length)} to Notion` : 'Add to Notion'}
          </button>
        </div>
      )}
      {(busy || result) && (
        <p className={`status ${busy ? 'busy' : result?.ok ? 'ok' : 'error'}`} role="status">
          {busy ? 'Adding to Notion…' : result?.text}
        </p>
      )}
    </div>
  );
}
