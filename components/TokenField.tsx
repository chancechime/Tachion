import { useState } from 'react';
import { send } from '@/lib/messages';

type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text: string };

/** Notion integration token: paste, check with Notion (saved only when it works). */
export function TokenField({
  initial,
  onVerified,
}: {
  initial: string;
  onVerified: (token: string, workspace: string) => void;
}) {
  const [token, setToken] = useState(initial);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' });

  const check = async () => {
    const t = token.trim();
    if (!t) {
      setStatus({ kind: 'error', text: 'Paste the token first.' });
      return;
    }
    setStatus({ kind: 'busy', text: 'Checking with Notion…' });
    try {
      const info = await send({ type: 'verifyToken', token: t });
      const where = info.workspace ? `“${info.workspace}”` : 'your workspace';
      setStatus({ kind: 'ok', text: `Connected to ${where}.` });
      onVerified(t, info.workspace);
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <div className="token-field">
      <label className="field">
        <span className="label">Integration token</span>
        <div className="inline">
          <input
            type={show ? 'text' : 'password'}
            aria-label="Integration token"
            autoComplete="off"
            spellCheck={false}
            placeholder="ntn_…"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void check();
            }}
          />
          <button type="button" className="ghost" onClick={() => setShow((s) => !s)}>
            {show ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>
      <div className="inline">
        <button
          type="button"
          className="primary"
          disabled={status.kind === 'busy'}
          onClick={() => void check()}
        >
          Check token
        </button>
        {status.text && (
          <span className={`status ${status.kind}`} role="status">
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}
