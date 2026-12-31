import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { FieldKey } from '@/lib/fields';
import { today } from '@/lib/dates';
import { parseSalary, type FormValues } from '@/lib/map';
import { payFacts, tileExtras, type TileSize } from '@/lib/tiles';
import {
  daysFrom,
  dollars,
  isYearlyPay,
  rangeText,
  relativeDay,
  type PayRange,
} from '@/lib/visuals';
import { play } from './motion';
import { DayStrip } from './visuals/DayStrip';
import { PayBar } from './visuals/PayBar';

/** Read-only facts taken from Notes ("medical, 401(k)"). */
export function Facts({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <span className="facts">
      {items.map((text) => (
        <span key={text} className="fact">
          {text}
        </span>
      ))}
    </span>
  );
}

type PayEnd = 'min' | 'max';

/**
 * The posting's lowest and highest pay as two amounts to type in. Changes apply while typing, as
 * soon as they're a plausible amount; crossing the other end swaps them.
 */
function PayEnds({ range, onChange }: { range: PayRange; onChange: (range: PayRange) => void }) {
  const [edit, setEdit] = useState<{ end: PayEnd; text: string; other: number | null } | null>(
    null,
  );
  const one = range.min === range.max;
  const written = { min: dollars(range.min), max: one ? '' : dollars(range.max) };

  const apply = (text: string, other: number | null, done: boolean) => {
    const typed = parseSalary(text);
    let next: PayRange | null = null;
    if (!text.trim()) next = other === null ? null : { min: other, max: other };
    // Far below the other end is an amount still being typed.
    else if (isYearlyPay(typed) && (done || typed >= (other ?? typed) / 4))
      next = { min: Math.min(typed, other ?? typed), max: Math.max(typed, other ?? typed) };
    if (next && (next.min !== range.min || next.max !== range.max)) onChange(next);
  };

  const end = (which: PayEnd) => {
    const other = which === 'min' ? (one ? null : range.max) : range.min;
    const editing = edit?.end === which;
    return (
      <input
        aria-label={which === 'min' ? 'Posting’s lowest pay' : 'Posting’s highest pay'}
        inputMode="decimal"
        placeholder="max"
        value={
          editing
            ? edit.text
            : edit
              ? edit.other === null
                ? ''
                : dollars(edit.other)
              : written[which]
        }
        onFocus={() => setEdit({ end: which, text: written[which], other })}
        onChange={(e) => {
          const from = editing ? edit.other : other;
          setEdit({ end: which, text: e.target.value, other: from });
          apply(e.target.value, from, false);
        }}
        onBlur={() => {
          if (editing) apply(edit.text, edit.other, true);
          setEdit(null);
        }}
      />
    );
  };

  return (
    <span className="pay-range">
      <span className="muted">Posting </span>
      {end('min')}
      <span className="muted"> to </span>
      {end('max')}
    </span>
  );
}

/**
 * Beside or below the amount at Full row and Tall: the posting's pay (from Notes) as a range on a
 * bar that also marks the amount, or as it's written.
 */
export function PayView({
  notes,
  salary,
  size,
  onRange,
}: {
  notes: string;
  salary: string;
  size: TileSize;
  /** Makes the range editable (previews leave it out). */
  onRange?: (range: PayRange) => void;
}) {
  const { range, pay, chips } = payFacts(notes);
  const tall = size === 'tall';
  if (size === 'half' || (!pay && !(tall && chips.length))) return null;
  return (
    <span className="pay-view">
      {range ? (
        <>
          {onRange ? (
            <PayEnds range={range} onChange={onRange} />
          ) : (
            // The bar's name has the amounts for screen readers.
            <span className="pay-range" aria-hidden="true">
              <span className="muted">Posting </span>
              {rangeText(range)}
            </span>
          )}
          <PayBar range={range} amount={parseSalary(salary)} />
        </>
      ) : (
        pay && (
          <span className="tile-extra-line">
            <span className="muted">Pay </span>
            {pay}
          </span>
        )
      )}
      {tall && <Facts items={chips} />}
    </span>
  );
}

/** "In 7 days" for a date field; undefined without a full date. */
export function whenText(iso: string): string | undefined {
  const days = daysFrom(iso, today());
  return days === null ? undefined : relativeDay(days);
}

/** Follow-up at Tall: how soon in large text, over the next two weeks. */
export function SoonView({ date }: { date: string }) {
  const text = whenText(date);
  const big = useRef<HTMLSpanElement>(null);
  const was = useRef(text);
  useLayoutEffect(() => {
    if (was.current && was.current !== text)
      play(big.current, [{ opacity: 0 }, { opacity: 1 }], 'fast');
    was.current = text;
  }, [text]);
  if (!text) return null;
  return (
    <span className="soon-view">
      <span ref={big} className="big">
        {text}
      </span>
      <DayStrip days={daysFrom(date, today())} />
    </span>
  );
}

/**
 * What a tile shows beyond its control at Full row and Tall: the weekday or quick picks of a
 * date, the closest saved roles and cities.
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
}): ReactNode {
  const { lines, picks } = tileExtras(fieldKey, size, values, options, today());
  if (!lines.length && !picks.length) return null;
  return (
    <div className="tile-extras">
      {lines.map((l) => (
        <span key={l} className="tile-extra-line">
          {l}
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
