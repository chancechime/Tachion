import { today } from '@/lib/dates';
import type { FieldKey } from '@/lib/fields';
import type { FormValues } from '@/lib/map';
import { CHOICE_FIELDS, choiceStyle, tileExtras, type TileSize } from '@/lib/tiles';

/** A field's value as text; '' when it's empty. */
function valueText(key: FieldKey, v: FormValues): string {
  switch (key) {
    case 'role':
      return v.roles.join(', ').trim();
    case 'city':
      return v.cities.map((c) => c.trim()).join(', ');
    case 'dateApplied':
    case 'followUp': {
      const [y, m, d] = v[key].split('-').map(Number);
      if (!y || !m || !d) return '';
      return new Date(y, m - 1, d).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }
    default:
      return v[key].trim();
  }
}

/**
 * Read-only text for a field at a size, with the entry's own values. Used for the tiles in edit
 * mode and for the size picker, so what the picker shows is what the tile becomes. Spans only:
 * it sits inside buttons.
 */
export function TilePreview({
  fieldKey,
  size,
  values,
  label,
  options,
}: {
  fieldKey: FieldKey;
  size: TileSize;
  values: FormValues;
  label: string;
  /** Options of the field's column. */
  options: string[];
}) {
  const text = valueText(fieldKey, values);
  const { lines, picks } = tileExtras(fieldKey, size, values, options, today());
  const isChoice = CHOICE_FIELDS.includes(fieldKey);
  const buttons = isChoice && choiceStyle(fieldKey, size, options.length) === 'buttons';
  const shown = text && !options.some((o) => o.trim() === text) ? [...options, text] : options;

  return (
    <span className={`tile-preview ${size}`}>
      <span className="label">{label}</span>
      {buttons && shown.length > 0 ? (
        <span className="preview-row">
          {shown.map((o) => (
            <span key={o} className={`preview-option${o.trim() === text ? ' on' : ''}`}>
              {o.trim()}
            </span>
          ))}
        </span>
      ) : (
        <span className="preview-body">
          <span className={`preview-value${isChoice ? ' dropdown' : ''}${text ? '' : ' muted'}`}>
            {/* Only a Tall Notes tile shows more than the first line. */}
            {(size === 'tall' ? text : text.split('\n')[0]) || 'Empty'}
          </span>
          {lines.map((l) => (
            <span key={l.name} className="preview-line">
              {l.name && <span className="muted">{l.name} </span>}
              {l.text}
            </span>
          ))}
        </span>
      )}
      {picks.length > 0 && (
        <span className="preview-row">
          {picks.map((p) => (
            <span key={p.value} className="preview-option">
              {p.label}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
