import { useState, type MouseEvent, type ReactNode } from 'react';
import { matchOption } from '@/lib/schema';
import type { TileSize } from '@/lib/tiles';

/** Who fills fields automatically. One place to change when there's another provider. */
export const AI_PROVIDER = 'Claude';

/** Marks a field the AI filled and the user hasn't edited since. */
function Sparkle() {
  return (
    <span
      className="ai-badge"
      role="img"
      aria-label={`Filled by ${AI_PROVIDER}`}
      title={`Filled by ${AI_PROVIDER}. Check it before saving.`}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path
          d="M6 0.5C6.5 3.9 8.1 5.5 11.5 6 8.1 6.5 6.5 8.1 6 11.5 5.5 8.1 3.9 6.5 0.5 6 3.9 5.5 5.5 3.9 6 0.5Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

export function Field({
  label,
  children,
  ai,
  className,
  wide,
  size,
  icon,
  note,
  fieldKey,
  onClick,
}: {
  label: string;
  children: ReactNode;
  ai?: boolean;
  className?: string;
  /** Takes the whole row (a Half tile without a neighbor does too). */
  wide?: boolean;
  size?: TileSize;
  icon?: ReactNode;
  /** Small text at the right end of the label line ("In 7 days"). */
  note?: string;
  /** The field's key, so motion can match it with its tile. */
  fieldKey?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
}) {
  const classes = ['field', className, size, wide && 'wide', ai && 'ai'];
  return (
    <div className={classes.filter(Boolean).join(' ')} data-field={fieldKey} onClick={onClick}>
      <span className="label">
        {icon}
        <span className="label-text">{label}</span>
        {ai && <Sparkle />}
        {note && <span className="label-note">{note}</span>}
      </span>
      {children}
    </div>
  );
}

const ADD_NEW = '\u0000add';

/** Text box for an option that isn't in Notion yet. Enter or leaving it keeps the value, Esc doesn't. */
function NewOption({
  label,
  options,
  onDone,
}: {
  label: string;
  options: string[];
  /** The typed value (an existing option when it matches one), or null when cancelled or empty. */
  onDone: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState('');
  const finish = (keep: boolean) => {
    const typed = keep ? draft.trim() : '';
    onDone(typed ? (matchOption(options, typed) ?? typed) : null);
  };
  return (
    <input
      aria-label={`New ${label}`}
      placeholder={`New ${label.toLowerCase()} option`}
      autoFocus
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          finish(true);
        } else if (e.key === 'Escape') {
          // Leave the text box, not the whole form.
          e.preventDefault();
          finish(false);
        }
      }}
    />
  );
}

/**
 * Dropdown over the column's options. With `allowNew` (a select column) it ends in "Add new…",
 * which turns into a text box; the typed value is shown as "(new)" and Notion adds it on save.
 */
export function Select({
  label,
  options,
  value,
  onChange,
  allowNew,
  mark,
  empty = '—',
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  allowNew?: boolean;
  /** Small picture beside the current value (see visuals/marks.tsx). */
  mark?: (option: string) => ReactNode;
  /** Shown while nothing is chosen. */
  empty?: string;
}) {
  const [adding, setAdding] = useState(false);
  const isNew = !!value && !options.includes(value);

  if (adding) {
    return (
      <NewOption
        label={label}
        options={options}
        onDone={(v) => {
          if (v) onChange(v);
          setAdding(false);
        }}
      />
    );
  }

  return (
    <div className="select-row">
      {mark?.(value)}
      <select
        aria-label={label}
        className={value ? undefined : 'empty'}
        value={value}
        onChange={(e) => {
          if (e.target.value === ADD_NEW) setAdding(true);
          else onChange(e.target.value);
        }}
      >
        <option value="">{value ? '—' : empty}</option>
        {isNew && <option value={value}>{value.trim()} (new)</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {o.trim()}
          </option>
        ))}
        {allowNew && <option value={ADD_NEW}>Add new…</option>}
      </select>
    </div>
  );
}

/**
 * Single-choice buttons; clicking the selected one clears it. With `allowNew` (a select column)
 * they end in "Add new…", as in Select.
 */
export function Segmented({
  label,
  options,
  value,
  onChange,
  allowNew,
  wrap,
  mark,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  allowNew?: boolean;
  /** Buttons keep their own width and run over several lines (Tall tiles). */
  wrap?: boolean;
  /** Small picture before each option's name. */
  mark?: (option: string) => ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  if (!options.length && !allowNew)
    return <span className="muted small">No options in Notion</span>;
  if (adding) {
    return (
      <NewOption
        label={label}
        options={options}
        onDone={(v) => {
          if (v) onChange(v);
          setAdding(false);
        }}
      />
    );
  }
  const isNew = !!allowNew && !!value && !options.includes(value);
  return (
    <div className={`segmented${wrap ? ' wrap' : ''}`} role="radiogroup" aria-label={label}>
      {[...options, ...(isNew ? [value] : [])].map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          className={value === o ? 'on' : ''}
          onClick={() => onChange(value === o ? '' : o)}
        >
          {mark?.(o)}
          {o.trim()}
          {isNew && o === value && ' (new)'}
        </button>
      ))}
      {allowNew && (
        <button type="button" className="add-new" onClick={() => setAdding(true)}>
          Add new…
        </button>
      )}
    </div>
  );
}
