import { SILENT_SITES } from '@/lib/applied';
import type { Settings } from '@/lib/storage';

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
}

/** Turns the "Applied?" card on or off; in options and setup. */
export function AppliedCardToggle({ settings, onChange }: Props) {
  return (
    <label className="radio">
      <input
        type="checkbox"
        checked={settings.appliedCard}
        onChange={(e) => onChange({ appliedCard: e.target.checked })}
      />
      <span>
        <strong>Ask to save after I apply</strong>
        <span className="muted small block">
          When an application goes through on Greenhouse, Lever or Ashby, a small “Applied?” card
          appears in the corner. Nothing is saved until you press Save.
        </span>
      </span>
    </label>
  );
}

/** The "Applied?" card and the per-site silent logging switches. */
export function AppliedSettings({ settings, onChange }: Props) {
  const { appliedSilent } = settings;
  return (
    <>
      <AppliedCardToggle settings={settings} onChange={onChange} />
      <h3>Save without asking</h3>
      <p className="muted small">
        Off by default. On a site you tick, the application is added to Notion as soon as it goes
        through, and a notice with Undo appears. Jobs you’ve already logged are skipped, and Claude
        is never used. If something is missing, Tachion asks instead.
      </p>
      {SILENT_SITES.map(({ site, name }) => (
        <label key={site} className="radio">
          <input
            type="checkbox"
            checked={appliedSilent.includes(site)}
            onChange={(e) =>
              onChange({
                appliedSilent: e.target.checked
                  ? [...appliedSilent, site]
                  : appliedSilent.filter((s) => s !== site),
              })
            }
          />
          <span>
            <strong>{name}</strong>
          </span>
        </label>
      ))}
    </>
  );
}
