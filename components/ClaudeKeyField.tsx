import { useState } from 'react';
import { send } from '@/lib/messages';

type Status = { kind: 'idle' | 'busy' | 'ok' | 'error'; text: string };

/** Anthropic API key: paste, check with Anthropic (a free request), saved only when it works. */
export function ClaudeKeyField({ initial, onSaved }: { initial: string; onSaved?: () => void }) {
  const [key, setKey] = useState(initial);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<Status>(
    initial ? { kind: 'ok', text: 'Key saved.' } : { kind: 'idle', text: '' },
  );

  const check = async () => {
    const k = key.trim();
    if (!k) {
      setStatus({ kind: 'error', text: 'Paste the key first.' });
      return;
    }
    setStatus({ kind: 'busy', text: 'Checking with Anthropic…' });
    try {
      await send({ type: 'verifyClaudeKey', key: k });
      setStatus({ kind: 'ok', text: 'Key works. Claude will read postings for you.' });
      onSaved?.();
    } catch (err) {
      setStatus({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <div className="token-field">
      <label className="field">
        <span className="label">Anthropic API key</span>
        <div className="inline">
          <input
            type={show ? 'text' : 'password'}
            aria-label="Anthropic API key"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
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
          Check key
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
