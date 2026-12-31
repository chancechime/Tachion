import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { formShortcut, SHORTCUTS_PAGE } from '@/lib/shortcut';

/** The form's current keyboard shortcut and how to change it (only the browser's page can). */
export function ShortcutInfo() {
  const [shortcut, setShortcut] = useState<string | null>(null);

  useEffect(() => {
    const read = () =>
      void browser.commands.getAll().then(
        (commands) => setShortcut(formShortcut(commands)),
        () => {},
      );
    read();
    // Back from the browser's shortcuts page: show what was set there.
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, []);

  if (shortcut === null) return null;
  return (
    <div className="shortcut">
      <strong>Keyboard shortcut</strong>
      <p className="muted small">
        {shortcut ? (
          <>
            Press <strong>{shortcut}</strong> to open the form, the same as clicking the icon.
          </>
        ) : (
          'No shortcut is set. Another extension may already use the suggested one.'
        )}{' '}
        {shortcut ? 'Change it' : 'Set one'} at {SHORTCUTS_PAGE}.
      </p>
      <button
        type="button"
        className="ghost small-button"
        onClick={() => void browser.tabs.create({ url: SHORTCUTS_PAGE })}
      >
        {shortcut ? 'Change shortcut' : 'Set a shortcut'}
      </button>
    </div>
  );
}
