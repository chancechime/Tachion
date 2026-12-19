import { fieldOptions, type FieldKey, type FieldMap } from '@/lib/fields';
import type { NormalizedSchema } from '@/lib/schema';
import type { TrackerDb } from '@/lib/storage';

type DefaultKey = 'defaultStage' | 'defaultTier' | 'defaultBase';

const DEFAULTS: [DefaultKey, FieldKey, string][] = [
  ['defaultStage', 'stage', 'Default stage'],
  ['defaultTier', 'tier', 'Default tier'],
  ['defaultBase', 'base', 'Base when none used yet'],
];

/** Stage, Tier and Base a new entry starts with in this database (only fields in use). */
export function TrackerDefaults({
  db,
  schema,
  map,
  onChange,
}: {
  db: TrackerDb;
  schema: NormalizedSchema | null;
  map: FieldMap;
  onChange: (patch: Partial<TrackerDb>) => void;
}) {
  const shown = DEFAULTS.filter(([, field]) => map[field]);
  if (!shown.length) return null;
  return (
    <div className="grid">
      {shown.map(([key, field, label]) => {
        const options = fieldOptions(schema, map, field);
        const value = db[key];
        // The resume column goes by its own name (Base, Resume, CV…).
        const text = field === 'base' && map.base ? `${map.base.trim()} when none used yet` : label;
        return (
          <label key={key} className="field">
            <span className="label">{text}</span>
            <select
              aria-label={text}
              value={value}
              onChange={(e) => onChange({ [key]: e.target.value })}
            >
              <option value="">None</option>
              {value && !options.includes(value) && <option value={value}>{value.trim()}</option>}
              {options.map((o) => (
                <option key={o} value={o}>
                  {o.trim()}
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}
