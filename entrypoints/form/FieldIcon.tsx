import type { ReactNode } from 'react';
import type { FieldKey } from '@/lib/fields';

const PATHS: Partial<Record<FieldKey, ReactNode>> = {
  role: <path d="M3 6h12v8H3zM7 6V4h4v2" />,
  salary: <path d="M9 3v12M12 6c-1-1.5-6-1.5-6 .8 0 2.6 6 1.6 6 4.3 0 2.4-5 2.4-6 .7" />,
  stage: <path d="M4 15V3l9 3-9 4" />,
  workType: <path d="M3 9l6-5 6 5M5 8v6h8V8" />,
  city: (
    <path d="M9 16s5-4.5 5-8.5a5 5 0 0 0-10 0C4 11.5 9 16 9 16zM9 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" />
  ),
  followUp: <path d="M3 5h12v10H3zM3 8h12M6 3v3M12 3v3" />,
  dateApplied: <path d="M3 5h12v10H3zM3 8h12M6 3v3M12 3v3M7 11.5l1.5 1.5 3-3" />,
  tier: <path d="M9 3l1.8 4 4.2.4-3.2 2.8 1 4.2L9 12.2 5.2 14.4l1-4.2L3 7.4 7.2 7z" />,
  base: <path d="M5 3h6l3 3v9H5zM11 3v3h3" />,
  notes: <path d="M4 5h10M4 9h10M4 13h6" />,
  source: <path d="M10 3h5v5M15 3L8 10M12 10v5H3V6h5" />,
  website: (
    <path d="M9 3a6 6 0 1 0 0 12A6 6 0 0 0 9 3zM3 9h12M9 3c3 3 3 9 0 12M9 3c-3 3-3 9 0 12" />
  ),
  contact: <path d="M9 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 15c.5-3 2.5-4 5.5-4s5 1 5.5 4" />,
};

/** The field's line icon, before its label. The label says the same, so it's hidden from readers. */
export function FieldIcon({ fieldKey }: { fieldKey: FieldKey }) {
  return (
    <svg className="field-icon" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      {PATHS[fieldKey]}
    </svg>
  );
}

export function WarningIcon() {
  return (
    <svg className="field-icon" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true">
      <path d="M9 3l7 12H2zM9 7.5v3.5M9 13v.1" />
    </svg>
  );
}

const NOTION_COLORS = [
  'gray',
  'brown',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'red',
];

/** An option's color in Notion, always beside its name. Draws nothing without a known color. */
export function OptionDot({ color }: { color?: string }) {
  // Notion shows "default" options in light gray.
  const name = color === 'default' ? 'gray' : color;
  if (!name || !NOTION_COLORS.includes(name)) return null;
  return <span className={`dot dot-${name}`} aria-hidden="true" />;
}
