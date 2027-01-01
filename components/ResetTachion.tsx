import { useEffect, useRef, useState } from 'react';
import { resetTachion } from '@/lib/storage';

const ERASED = [
  'Your Notion token and Claude key',
  'Linked databases, field matches and form layout',
  'Defaults, places, display and job site choices',
  'Unsaved drafts and your last job search',
];
const KEPT = [
  'Every application, contact and page in Notion',
  'Your databases and their columns',
  'Your count of logged applications',
];

/** Erases Tachion's settings after two confirmations, then goes back to setup. */
export function ResetTachion() {
  /** 0: just the button, 1: what goes and what stays, 2: last check. */
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const safe = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  // Each question starts on the button that changes nothing; canceling returns to the first one.
  useEffect(() => {
    if (step) {
      opened.current = true;
      safe.current?.focus();
    } else if (opened.current) start.current?.focus();
  }, [step]);

  const cancel = () => {
    setStep(0);
    setError('');
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      await resetTachion();
      location.replace('/setup.html');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <section
      className="reset"
      aria-labelledby="reset-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && step && !busy) cancel();
      }}
    >
      <h2 id="reset-title">Reset Tachion</h2>
      <p className="muted small">
        Erases Tachion’s settings in this browser and takes you back to setup. Nothing in Notion
        changes.
      </p>

      {step === 0 && (
        <div className="inline">
          <button ref={start} type="button" className="danger-outline" onClick={() => setStep(1)}>
            Reset Tachion…
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="reset-box" role="group" aria-labelledby="reset-what">
          <h3 id="reset-what">Here’s what happens</h3>
          <div className="reset-lists">
            <div>
              <strong className="reset-erased">Erased from this browser</strong>
              <ul className="reset-erased">
                {ERASED.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
            <div>
              <strong className="reset-kept">Safe</strong>
              <ul className="reset-kept">
                {KEPT.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="inline">
            <button type="button" className="danger-outline" onClick={() => setStep(2)}>
              Continue
            </button>
            <button ref={safe} type="button" className="ghost" onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="reset-box last" role="group" aria-labelledby="reset-sure">
          <h3 id="reset-sure">Erase your settings and start over?</h3>
          <p>
            You can’t undo this. You’ll need to paste a Notion token again. Your Notion databases
            stay exactly as they are.
          </p>
          {/* The safe button comes first, where Continue was, so a double click can't erase anything. */}
          <div className="inline">
            <button ref={safe} type="button" className="ghost" disabled={busy} onClick={cancel}>
              Keep my settings
            </button>
            <button type="button" className="danger" disabled={busy} onClick={() => void reset()}>
              {busy ? 'Erasing…' : 'Erase and start over'}
            </button>
          </div>
          {error && (
            <p className="status error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
