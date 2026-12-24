import { useState, type ReactNode } from 'react';
import { matchOption } from '@/lib/schema';

export function Field({
  label,
  children,
  ai,
  className,
  wide,
}: {
  label: string;
  children: ReactNode;
  ai?: boolean;
  className?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={`field${className ? ` ${className}` : ''}${wide ? ' wide' : ''}${ai ? ' ai' : ''}`}
    >
      <span className="label">
        {label}
        {ai && (
          <span className="ai-badge" title="Filled by Claude. Check it before saving.">
            Claude
          </span>
        )}
      </span>
      {children}
    </div>
  );
}

const ADD_NEW = '\u0000add';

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
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  allowNew?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const isNew = !!value && !options.includes(value);

  if (adding) {
    const finish = (keep: boolean) => {
      const typed = draft.trim();
      if (keep && typed) onChange(matchOption(options, typed) ?? typed);
      setAdding(false);
      setDraft('');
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

  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (e.target.value === ADD_NEW) setAdding(true);
        else onChange(e.target.value);
      }}
    >
      <option value="">—</option>
      {isNew && <option value={value}>{value.trim()} (new)</option>}
      {options.map((o) => (
        <option key={o} value={o}>
          {o.trim()}
        </option>
      ))}
      {allowNew && <option value={ADD_NEW}>Add new…</option>}
    </select>
  );
}

/** Single-choice buttons; clicking the selected one clears it. */
export function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  if (!options.length) return <span className="muted small">No options in Notion</span>;
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          className={value === o ? 'on' : ''}
          onClick={() => onChange(value === o ? '' : o)}
        >
          {o.trim()}
        </button>
      ))}
    </div>
  );
}
