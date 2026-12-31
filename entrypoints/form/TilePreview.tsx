import type { ReactNode } from 'react';
import { today } from '@/lib/dates';
import type { FieldKey } from '@/lib/fields';
import { parseSalary, type FormValues } from '@/lib/map';
import { matchOption } from '@/lib/schema';
import {
  CHOICE_FIELDS,
  choiceStyle,
  linesNote,
  noteChips,
  payFacts,
  tileExtras,
  type TileSize,
} from '@/lib/tiles';
import { shortMoney, stageTrack } from '@/lib/visuals';
import { FieldIcon, WarningIcon } from './FieldIcon';
import { Facts, PayView, SoonView, whenText } from './TileExtras';
import { optionMark } from './visuals/marks';
import { StageTrackView } from './visuals/StageTrackView';

function dateText(iso: string, year: boolean): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(year && { year: 'numeric' }),
  });
}

/** A field's value as text; '' when it's empty. */
function valueText(key: FieldKey, v: FormValues, mini?: boolean): string {
  switch (key) {
    case 'role':
      return v.roles.join(', ').trim();
    case 'city':
      return v.cities.map((c) => c.trim()).join(', ');
    case 'dateApplied':
    case 'followUp':
      return dateText(v[key], !mini);
    case 'salary': {
      const amount = mini ? parseSalary(v.salary) : null;
      return amount ? shortMoney(amount) : v.salary.trim();
    }
    default:
      return v[key].trim();
  }
}

/**
 * Read-only drawing of a field at a size, with the entry's own values and the form's visuals.
 * Used for the tiles in edit mode and, as `mini`, for the size picker. Spans only: it sits
 * inside buttons.
 */
export function TilePreview({
  fieldKey,
  size,
  values,
  label,
  options,
  colors,
  groups,
  empty,
  gone,
  mini,
}: {
  fieldKey: FieldKey;
  size: TileSize;
  values: FormValues;
  label: string;
  /** Options of the field's column. */
  options: string[];
  /** Option name -> Notion color. */
  colors?: Record<string, string>;
  /** Stage only: Notion's status groups. */
  groups?: { name: string; options: string[] }[];
  /** Shown without a value ("Add salary"). */
  empty: string;
  /** The field's column isn't in Notion any more. */
  gone?: boolean;
  /** Small, for the size picker: short amounts, and no quick picks. */
  mini?: boolean;
}) {
  const text = valueText(fieldKey, values, mini);
  const isDate = fieldKey === 'dateApplied' || fieldKey === 'followUp';
  const note =
    fieldKey === 'notes' && size === 'full'
      ? linesNote(values.notes)
      : isDate && !mini && !(fieldKey === 'followUp' && size === 'tall')
        ? whenText(values[fieldKey])
        : undefined;

  const frame = (body: ReactNode) => (
    <span className={`tile-preview ${size} ${fieldKey}${gone ? ' gone' : ''}`}>
      <span className="label">
        {gone ? <WarningIcon /> : <FieldIcon fieldKey={fieldKey} />}
        <span className="label-text">{label}</span>
        {note && <span className="label-note">{note}</span>}
      </span>
      {body}
    </span>
  );
  if (gone) return frame(<span>Column is gone</span>);

  const value = (shown: string, extra = '', before?: ReactNode, after?: ReactNode) => (
    <span className={`preview-value ${extra}${shown ? '' : ' muted'}`}>
      {before}
      {shown || empty}
      {after}
    </span>
  );

  if (CHOICE_FIELDS.includes(fieldKey)) {
    const mark = optionMark(fieldKey, options, colors);
    const dropdown = value(text, 'dropdown', mark(text));
    const known = !text || !!matchOption(options, text);
    const buttons = (
      <span className="preview-row">
        {(known ? options : [...options, text]).map((o) => {
          const on = o.trim() === text;
          // The small Full row has room for one name; the others show only their picture.
          const brief = mini && size === 'full' && !on && text;
          return (
            <span key={o} className={`preview-option${on ? ' on' : ''}`}>
              {mark(o)}
              {!brief && o.trim()}
            </span>
          );
        })}
      </span>
    );
    const track = stageTrack(values.stage, options, groups);
    if (fieldKey === 'stage' && size !== 'half' && track.kind !== 'none')
      return frame(
        <>
          <StageTrackView track={track} current={values.stage} named={mini} />
          {size === 'tall' ? buttons : track.kind === 'groups' && !mini && dropdown}
        </>,
      );
    const isButtons =
      options.length > 0 && choiceStyle(fieldKey, size, options.length) !== 'dropdown';
    const city = fieldKey === 'workType' && size === 'tall' && valueText('city', values);
    return frame(
      <>
        {isButtons ? buttons : dropdown}
        {city && <span className="preview-line">{city}</span>}
      </>,
    );
  }

  if (fieldKey === 'salary' && size !== 'half') {
    const { range } = payFacts(values.notes);
    if (mini && range) return frame(<PayView notes={values.notes} size={size} />);
    if (size === 'full')
      return frame(
        <span className="preview-body">
          {value(text)}
          <PayView notes={values.notes} size={size} />
        </span>,
      );
    return frame(
      <>
        <PayView notes={values.notes} size={size} />
        {range && <span className="saved-label">Saved amount</span>}
        {value(text, range ? '' : 'big')}
      </>,
    );
  }

  if (fieldKey === 'notes') {
    if (size !== 'tall') return frame(value(text.split('\n')[0]!));
    const { chips, rest } = noteChips(values.notes);
    return frame(
      <>
        <Facts items={chips} />
        {(rest.trim() || !chips.length) && value(rest.trim())}
      </>,
    );
  }

  const { lines, picks } = tileExtras(fieldKey, size, values, options, today());
  const soon = fieldKey === 'followUp' && size === 'tall' && !!text;
  const named = fieldKey === 'role' ? values.roles : fieldKey === 'city' ? values.cities : [];
  // A text column has no options, so nothing in it counts as new.
  const isNew =
    size !== 'half' && options.length > 0 && named.some((v) => !matchOption(options, v));
  return frame(
    <>
      {soon && <SoonView date={values.followUp} />}
      <span className="preview-body">
        {!(soon && mini) &&
          value(
            // The small date tiles say how soon, as the label line has no room for it.
            (mini && isDate && whenText(values[fieldKey])) || text,
            '',
            undefined,
            isNew && <span className="new-mark">new</span>,
          )}
        {mini && isDate && size === 'full' && text && <span className="preview-line">{text}</span>}
        {!mini &&
          lines.map((l) => (
            <span key={l} className="preview-line">
              {l}
            </span>
          ))}
      </span>
      {picks.length > 0 && !mini && (
        <span className="preview-row">
          {picks.map((p) => (
            <span key={p.value} className="preview-option">
              {p.label}
            </span>
          ))}
        </span>
      )}
    </>,
  );
}
