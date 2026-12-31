import type { FieldKey } from '@/lib/fields';
import { today } from '@/lib/dates';
import type { FormValues } from '@/lib/map';
import { tileExtras, type TileSize } from '@/lib/tiles';

/**
 * What a tile shows beyond its control at Full row and Tall: the pay lines beside Salary (read
 * only, from Notes), the weekday or quick picks of a date, the closest saved roles and cities.
 */
export function TileExtras({
  fieldKey,
  size,
  values,
  options = [],
  onPick,
}: {
  fieldKey: FieldKey;
  size: TileSize;
  values: FormValues;
  /** Saved options to suggest from (Role and City). */
  options?: string[];
  onPick?: (value: string) => void;
}) {
  const { lines, picks } = tileExtras(fieldKey, size, values, options, today());
  if (!lines.length && !picks.length) return null;
  return (
    <div className="tile-extras">
      {lines.map((l) => (
        <span key={l.name} className="tile-extra-line">
          {l.name && <span className="muted">{l.name} </span>}
          {l.text}
        </span>
      ))}
      {picks.length > 0 && (
        <div className="picks">
          {picks.map((p) => (
            <button
              key={p.value}
              type="button"
              className="pick"
              title={`Use ${p.label}`}
              onClick={() => onPick?.(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
