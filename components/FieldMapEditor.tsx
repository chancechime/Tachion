import {
  columnsFor,
  FIELD_BY_KEY,
  mapProblems,
  normalizeOrder,
  type FieldKey,
  type FieldMap,
} from '@/lib/fields';
import type { NormalizedSchema } from '@/lib/schema';
import { SortableList } from './Sortable';

interface Props {
  schema: NormalizedSchema | null;
  map: FieldMap;
  order: FieldKey[];
  /** Fields ticked off (kept matched, but not shown or saved). */
  hidden: FieldKey[];
  onChange: (next: { map: FieldMap; order: FieldKey[]; hidden: FieldKey[] }) => void;
}

const TYPE_NAMES: Record<string, string> = {
  title: 'title',
  rich_text: 'text',
  multi_select: 'multi-select',
  select: 'select',
  status: 'status',
  url: 'URL',
  date: 'date',
  number: 'number',
  email: 'email',
  phone_number: 'phone',
};

/**
 * Which column each Tachion field goes to, and the order of the fields in the form.
 * Company (the title) and Link (the duplicate check) are required and stay on top.
 */
export function FieldMapEditor({ schema, map, order, hidden, onChange }: Props) {
  const fullOrder = normalizeOrder(order);
  const problems = schema ? mapProblems(map, schema) : [];

  const setColumn = (key: FieldKey, col: string) => {
    const next = { ...map };
    if (col) next[key] = col;
    else delete next[key];
    onChange({ map: next, order: fullOrder, hidden });
  };

  const setShown = (key: FieldKey, shown: boolean) => {
    const next = hidden.filter((k) => k !== key);
    onChange({ map, order: fullOrder, hidden: shown ? next : [...next, key] });
  };

  const picker = (key: FieldKey) => {
    const def = FIELD_BY_KEY[key];
    const cols = columnsFor(key, schema);
    const current = map[key] ?? '';
    const shown = def.required || (!!current && !hidden.includes(key));
    return (
      <div className="map-row">
        <label className="map-field">
          <input
            type="checkbox"
            aria-label={`Show ${def.label} in the form`}
            title={
              def.required
                ? 'Always in the form'
                : current
                  ? 'Show in the form'
                  : 'Choose a column first'
            }
            checked={shown}
            disabled={def.required || !current}
            onChange={(e) => setShown(key, e.target.checked)}
          />
          <span>
            {def.label}
            {def.required && <span className="muted small"> required</span>}
          </span>
        </label>
        <select
          aria-label={`Column for ${def.label}`}
          value={current}
          onChange={(e) => setColumn(key, e.target.value)}
        >
          <option value="">{def.required ? 'Choose a column' : 'Not used'}</option>
          {current && !cols.includes(current) && (
            <option value={current}>{current.trim()} (missing)</option>
          )}
          {cols.map((c) => (
            <option key={c} value={c}>
              {c.trim()} · {TYPE_NAMES[schema?.properties[c]?.type ?? ''] ?? 'column'}
            </option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <div className="map-editor">
      {problems.length > 0 && (
        <div className="note warn" role="alert">
          {problems.join('. ')}.
        </div>
      )}
      <ul className="sortable pinned" aria-label="Required fields">
        {(['company', 'link'] as const).map((key) => (
          <li key={key} className="sortable-row">
            <span className="drag-handle placeholder" aria-hidden="true" />
            <div className="sortable-body">{picker(key)}</div>
          </li>
        ))}
      </ul>
      <SortableList
        label="Form fields, in form order"
        items={fullOrder}
        itemKey={(k) => k}
        itemLabel={(k) => FIELD_BY_KEY[k].label}
        dim={(k) => !map[k] || hidden.includes(k)}
        onReorder={(next) => onChange({ map, order: next, hidden })}
        renderItem={picker}
      />
      <p className="muted small">
        Untick a field to leave it out of the form (it keeps its column for later); the field next
        to it then takes the whole row. Drag the dots to change the order of the form. Work type and
        City may use the same column (e.g. one Location multi-select holding Remote, Hybrid, On-site
        and cities). Resume version is for people who keep several resumes (by field, level…); with
        one resume, leave it Not used. To resize fields, or arrange them on the form itself, press
        Edit layout at the end of the form.
      </p>
    </div>
  );
}
