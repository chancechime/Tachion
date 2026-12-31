import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { matchOption, optionKey } from '@/lib/schema';

const MAX_ROWS = 50;

interface Props {
  label: string;
  options: string[];
  /** More values to offer below the options that match what's typed; not in Notion yet. */
  suggest?: (query: string) => string[];
  value: string[];
  onChange: (value: string[]) => void;
  multiple?: boolean;
  placeholder?: string;
  /** Marks values that are not existing Notion options. */
  isNew?: (v: string) => boolean;
  /** Also write "new" beside those values. */
  tagNew?: boolean;
}

type Row = { kind: 'option' | 'suggestion' | 'create'; value: string };

/** Ranks options by prefix match first, then substring match. */
export function filterOptions(options: string[], query: string, exclude: string[]): string[] {
  const q = optionKey(query);
  const skip = new Set(exclude);
  if (!q) return options.filter((o) => !skip.has(o));
  const starts: string[] = [];
  const contains: string[] = [];
  for (const o of options) {
    if (skip.has(o)) continue;
    const k = optionKey(o);
    if (k.startsWith(q)) starts.push(o);
    else if (k.includes(q)) contains.push(o);
  }
  return [...starts, ...contains];
}

export function Combobox({
  label,
  options,
  suggest,
  value,
  onChange,
  multiple = true,
  placeholder,
  isNew,
  tagNew,
}: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const suggestions = suggest && open && query.trim() ? suggest(query) : [];
  const suggestionKey = suggestions.join('\n');
  const rows: Row[] = useMemo(() => {
    const matches = filterOptions(options, query, value).slice(0, MAX_ROWS);
    const out: Row[] = matches.map((v) => ({ kind: 'option', value: v }));
    const extra = suggestionKey ? suggestionKey.split('\n') : [];
    out.push(...extra.map((v): Row => ({ kind: 'suggestion', value: v })));
    const typed = query.trim();
    if (
      typed &&
      !matchOption(options, typed) &&
      !matchOption(extra, typed) &&
      !value.some((v) => optionKey(v) === optionKey(typed))
    )
      out.push({ kind: 'create', value: typed });
    return out;
  }, [options, suggestionKey, query, value]);

  const pick = (row: Row) => {
    const existing = matchOption(options, row.value) ?? row.value;
    onChange(multiple ? [...value, existing] : [existing]);
    setQuery('');
    setActive(0);
    if (!multiple) setOpen(false);
  };

  const remove = (v: string) => onChange(value.filter((x) => x !== v));

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && rows[active]) {
        e.preventDefault();
        pick(rows[active]);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (e.key === 'Backspace' && !query && value.length) {
      remove(value[value.length - 1]!);
    }
  };

  const activeRow = open ? rows[active] : undefined;

  return (
    <div className="combo">
      <div className="combo-box" onClick={() => inputRef.current?.focus()}>
        {value.map((v) => (
          <span
            key={v}
            className={`chip${isNew?.(v) ? ' chip-new' : ''}`}
            title={isNew?.(v) ? 'New option' : undefined}
          >
            {v.trim()}
            {tagNew && isNew?.(v) && <span className="new-mark">new</span>}
            <button
              type="button"
              className="chip-x"
              aria-label={`Remove ${v.trim()}`}
              onClick={(e) => {
                e.stopPropagation();
                remove(v);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeRow ? `${id}-opt-${active}` : undefined}
          value={query}
          placeholder={value.length && !multiple ? '' : placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
      </div>
      {open && rows.length > 0 && (
        <ul className="combo-list" id={listId} role="listbox" aria-label={label}>
          {rows.map((row, i) => (
            <li
              key={`${row.kind}:${row.value}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={`combo-row${i === active ? ' active' : ''}${row.kind === 'create' ? ' create' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(row)}
            >
              {row.kind === 'create' ? (
                <>
                  Add <strong>“{row.value}”</strong>
                </>
              ) : (
                <>
                  {row.value.trim()}
                  {row.kind === 'suggestion' && isNew && <span className="new-mark">new</span>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
