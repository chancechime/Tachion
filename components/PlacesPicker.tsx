import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadCityList, loadWorld } from '@/lib/cities';
import { isColumnGone, locationOptions, resolveMap } from '@/lib/fields';
import { send } from '@/lib/messages';
import { placeLookup, stateCities, stateName, type CityList } from '@/lib/places';
import { MAX_OPTIONS } from '@/lib/notion';
import { PROVINCES, STATES } from '@/lib/regions';
import type { NormalizedSchema } from '@/lib/schema';
import type { TrackerDb } from '@/lib/storage';

const FIRST_CITIES = 12;
/** More new options than this makes the column's menu in Notion long. */
const MANY = 100;
/** Up to this many chosen regions start with their cities in view. */
const OPEN_REGIONS = 3;
const byName = (a: string, b: string) => stateName(a).localeCompare(stateName(b));
const US = Object.keys(STATES).sort((a, b) => STATES[a]!.localeCompare(STATES[b]!));
const CANADA = [
  '@CA',
  ...Object.keys(PROVINCES)
    .map((c) => `CA-${c}`)
    .sort(byName),
];
const plural = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'place' : 'places'}`;
const without = (items: string[], drop: string[]) => items.filter((i) => !drop.includes(i));

/** A region in the lists to check. */
function regionLabel(id: string): string {
  if (id === 'DC') return 'Washington, DC';
  if (id === '@CA') return 'Anywhere in Canada';
  return id === '@GE' ? 'Georgia (country)' : stateName(id);
}

/** What the region itself is, as a place to add. */
function wholeLabel(id: string): string {
  if (id === 'DC') return 'DC';
  const kind = id.startsWith('@') ? 'country' : id.startsWith('CA-') ? 'province' : 'state';
  return `${stateName(id)} (whole ${kind})`;
}

/**
 * "Where are you looking?": the states, provinces and countries to favor (kept in this browser), and
 * for each one the places to add to the tracker's City column. Nothing reaches Notion until the button is pressed.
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
  const [countries, setCountries] = useState<string[]>([]);
  const [find, setFind] = useState('');
  /** Regions whose cities are in view. */
  const [open, setOpen] = useState(() => (states.length <= OPEN_REGIONS ? states : []));
  const [list, setList] = useState<CityList>();
  const [picked, setPicked] = useState<string[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void loadWorld().then((w) =>
      setCountries(
        Object.keys(w ?? {})
          .filter((id) => id.startsWith('@'))
          .sort(byName),
      ),
    );
  }, []);
  const chosen = states.join();
  useEffect(() => {
    let current = true;
    void loadCityList(chosen.split(',')).then((l) => current && setList(l));
    return () => {
      current = false;
    };
  }, [chosen]);

  const map = resolveMap(db.map, schema);
  const column = map.city && !isColumnGone(schema, map, 'city') ? map.city : undefined;
  const takesOptions = !!column && schema?.properties[column]?.type !== 'rich_text';
  const has = useMemo(
    () => placeLookup(locationOptions(schema, resolveMap(db.map, schema)).cities),
    [schema, db.map],
  );
  // Only what's still on screen and not in Notion yet.
  const offered = useMemo(
    () => new Set(states.flatMap((s) => [stateName(s), ...(list ? stateCities(list, s) : [])])),
    [states, list],
  );
  const pending = picked.filter((p) => offered.has(p) && !has(p));
  const room = MAX_OPTIONS - ((column && schema?.properties[column]?.options.length) || 0);
  const tooMany = pending.length > room;
  const count = takesOptions ? pending.length : 0;
  useEffect(() => onPending?.(count), [count, onPending]);

  const toggle = (items: string[], item: string) =>
    items.includes(item) ? items.filter((i) => i !== item) : [...items, item];

  const shownCountries = countries.filter(
    (id) => states.includes(id) || stateName(id).toLowerCase().includes(find.trim().toLowerCase()),
  );

  const toggleRegion = (id: string) => {
    if (!states.includes(id)) setOpen((o) => [...o, id]);
    onStates(toggle(states, id));
  };

  /** One fold of regions to check. `all`: with a button that checks or clears every one. */
  const regions = (
    title: string,
    label: string,
    ids: string[],
    all: boolean,
    extra?: ReactNode,
  ) => {
    const on = ids.filter((id) => states.includes(id));
    const full = on.length === ids.length;
    return (
      <details open={startOpen && title === 'US states'}>
        <summary>
          <strong>{title}</strong>{' '}
          <span className="muted small">
            {!on.length
              ? 'None chosen'
              : full && all
                ? 'All chosen'
                : on.length > 4
                  ? `${on.length} chosen`
                  : on.map(stateName).join(', ')}
          </span>
        </summary>
        {(all || on.length > 0) && (
          <div className="pick-actions">
            {all && !full && (
              <button
                type="button"
                className="link-button"
                onClick={() => onStates([...new Set([...states, ...ids])])}
              >
                Select all {label}
              </button>
            )}
            {on.length > 0 && (
              <button
                type="button"
                className="link-button"
                onClick={() => onStates(without(states, ids))}
              >
                Uncheck all {label}
              </button>
            )}
          </div>
        )}
        {extra}
        <div
          className="place-grid"
          role="group"
          aria-label={title === 'US states' ? 'States' : title}
        >
          {ids.map((id) => (
            <label key={id} className="place">
              <input
                type="checkbox"
                checked={states.includes(id)}
                onChange={() => toggleRegion(id)}
              />
              <span>{regionLabel(id)}</span>
            </label>
          ))}
        </div>
      </details>
    );
  };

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
    const there = has(name);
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
      {states.length > 0 && (
        <button
          type="button"
          className="link-button"
          disabled={busy}
          onClick={() => {
            onStates([]);
            setPicked([]);
            setResult(null);
          }}
        >
          Uncheck everything
        </button>
      )}
      {regions('US states', 'states', US, true)}
      {regions('Canada', 'provinces', CANADA, true)}
      {regions(
        'Other countries',
        'countries',
        shownCountries,
        false,
        <input
          type="search"
          aria-label="Find a country"
          placeholder="Find a country"
          value={find}
          onChange={(e) => setFind(e.target.value)}
        />,
      )}

      {states.length > 0 && !takesOptions && (
        <p className="muted small">
          {column
            ? 'Your City column is plain text, so there’s nothing to add to Notion. These choices still improve what the form suggests.'
            : 'City isn’t matched to a column in this database, so there’s nothing to add to Notion.'}
        </p>
      )}

      {takesOptions && states.length > 0 && <h3>Places to add to Notion</h3>}
      {takesOptions &&
        states.map((code) => {
          const cities = list ? stateCities(list, code) : [];
          const shown = all.includes(code) ? cities : cities.slice(0, FIRST_CITIES);
          const name = stateName(code);
          const left = cities.filter((c) => !has(c));
          const full = left.length > 0 && left.every((c) => picked.includes(c));
          const checked = [name, ...cities].filter((c) => pending.includes(c)).length;
          return (
            <details
              key={code}
              className="place-state"
              open={open.includes(code)}
              onToggle={(e) => {
                const isOpen = e.currentTarget.open;
                setOpen((o) => (isOpen ? [...new Set([...o, code])] : without(o, [code])));
              }}
            >
              <summary>
                <strong>{code === '@GE' ? regionLabel(code) : name}</strong>{' '}
                {checked > 0 && <span className="muted small">{plural(checked)} checked</span>}
              </summary>
              {open.includes(code) && (
                <div role="group" aria-label={`Places in ${name}`}>
                  {(left.length > 1 || checked > 0) && (
                    <div className="pick-actions">
                      {left.length > 1 && !full && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          onClick={() => {
                            setResult(null);
                            setPicked((p) => [...new Set([...p, ...left])]);
                            // Everything checked is in view, to uncheck what you don't want.
                            setAll((a) => [...a, code]);
                          }}
                        >
                          Select all {left.length} cities
                        </button>
                      )}
                      {checked > 0 && (
                        <button
                          type="button"
                          className="link-button"
                          disabled={busy}
                          onClick={() => setPicked((p) => without(p, [name, ...cities]))}
                        >
                          Uncheck all in {name}
                        </button>
                      )}
                    </div>
                  )}
                  <div className="place-grid">
                    {place(name, wholeLabel(code))}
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
              )}
            </details>
          );
        })}

      {takesOptions && tooMany && (
        <p className="status error" role="alert">
          Notion allows {MAX_OPTIONS.toLocaleString('en-US')} options in a column, and this one has
          room for {room.toLocaleString('en-US')} more. Uncheck {plural(pending.length - room)}.
        </p>
      )}
      {takesOptions && !tooMany && pending.length > MANY && (
        <p className="muted small">
          That makes a long menu in Notion. You don’t have to add them: the form suggests these
          cities anyway, and adds one when you save a job there.
        </p>
      )}
      {takesOptions && states.length > 0 && (
        <div className="inline add-places">
          <button
            type="button"
            className="primary"
            disabled={busy || !pending.length || tooMany}
            onClick={() => void add()}
          >
            {pending.length ? `Add ${plural(pending.length)} to Notion` : 'Add to Notion'}
          </button>
          {pending.length > 0 && (
            <button type="button" className="ghost" disabled={busy} onClick={() => setPicked([])}>
              Uncheck all places
            </button>
          )}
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
