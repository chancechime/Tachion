import { today } from '@/lib/dates';
import type { FieldKey } from '@/lib/fields';
import type { FormValues } from '@/lib/map';
import { FieldIcon, OptionDot, WarningIcon } from './FieldIcon';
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
  colors,
  empty,
  gone,
}: {
  fieldKey: FieldKey;
  size: TileSize;
  values: FormValues;
  label: string;
  /** Options of the field's column. */
  options: string[];
  /** Option name -> Notion color. */
  colors?: Record<string, string>;
  /** Shown without a value ("Add salary"). */
  empty: string;
  /** The field's column isn't in Notion any more. */
  gone?: boolean;
}) {
  const text = valueText(fieldKey, values);
  const { lines, picks } = tileExtras(fieldKey, size, values, options, today());
  const isChoice = CHOICE_FIELDS.includes(fieldKey);
  const buttons = isChoice && choiceStyle(fieldKey, size, options.length) === 'buttons';
  const shown = text && !options.some((o) => o.trim() === text) ? [...options, text] : options;

  const dot = (option: string) => (
    <OptionDot color={colors?.[options.find((o) => o.trim() === option.trim()) ?? '']} />
  );
  const heading = (
    <span className="label">
      {gone ? <WarningIcon /> : <FieldIcon fieldKey={fieldKey} />}
      <span className="label-text">{label}</span>
    </span>
  );
  if (gone)
    return (
      <span className={`tile-preview ${size} gone`}>
        {heading}
        <span>Column is gone</span>
      </span>
    );

  return (
    <span className={`tile-preview ${size} ${fieldKey}`}>
      {heading}
      {buttons && shown.length > 0 ? (
        <span className="preview-row">
          {shown.map((o) => (
            <span key={o} className={`preview-option${o.trim() === text ? ' on' : ''}`}>
              {dot(o)}
              {o.trim()}
            </span>
          ))}
        </span>
      ) : (
        <span className="preview-body">
          <span className={`preview-value${isChoice ? ' dropdown' : ''}${text ? '' : ' muted'}`}>
            {/* Only a Tall Notes tile shows more than the first line. */}
            {isChoice && dot(text)}
            {(size === 'tall' ? text : text.split('\n')[0]) || empty}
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
