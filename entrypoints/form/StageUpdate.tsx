import { useState } from 'react';
import { send } from '@/lib/messages';
import type { ExistingRow } from '@/lib/notion';

/**
 * Part of the "Already logged" banner: the row's stage and a way to change it. Writes to Notion
 * only when the button is pressed, and only the Stage column.
 */
export function StageUpdate({
  row,
  options,
  dataSourceId,
  onUpdated,
}: {
  row: ExistingRow;
  /** Options of the Stage column; none (unmatched or ticked off) hides the control. */
  options: string[];
  dataSourceId?: string;
  onUpdated: (stage: string) => void;
}) {
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  if (!options.length) return null;

  const update = async () => {
    setBusy(true);
    setMessage('');
    try {
      await send({ type: 'updateStage', pageId: row.id, stage: choice, dataSourceId });
      onUpdated(choice);
      setChoice('');
      setMessage('Stage updated.');
    } catch (err) {
      setMessage(`Couldn’t update the stage: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stage-update">
      <span>
        Stage: <strong>{row.stage?.trim() || 'none'}</strong>
      </span>
      <select
        aria-label="Change logged stage"
        value={choice}
        disabled={busy}
        onChange={(e) => {
          setChoice(e.target.value);
          setMessage('');
        }}
      >
        <option value="">Change to…</option>
        {options
          .filter((o) => o !== row.stage)
          .map((o) => (
            <option key={o} value={o}>
              {o.trim()}
            </option>
          ))}
      </select>
      <button
        type="button"
        className="ghost"
        disabled={busy || !choice}
        onClick={() => void update()}
      >
        {busy ? 'Updating…' : 'Update stage'}
      </button>
      {message && (
        <span className="stage-message" role="status">
          {message}
        </span>
      )}
    </div>
  );
}
