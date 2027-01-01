import { useEffect, useState, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import type { TokenKind } from '@/lib/notion';
import { getSettings } from '@/lib/storage';

/** The kind of the saved token, which decides whether pages need sharing. Follows a new token. */
export function useTokenKind(): TokenKind | undefined {
  const [kind, setKind] = useState<TokenKind>();
  useEffect(() => {
    const read = () => void getSettings().then((s) => setKind(s.tokenKind));
    read();
    browser.storage.local.onChanged.addListener(read);
    return () => browser.storage.local.onChanged.removeListener(read);
  }, []);
  return kind;
}

/** Coming back from Notion (after sharing something) refreshes an empty list by itself. */
export function useRefreshOnReturn(empty: boolean, load: () => void) {
  useEffect(() => {
    if (!empty) return;
    const onBack = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('focus', onBack);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      window.removeEventListener('focus', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [empty, load]);
}

/** Step-by-step sharing, shown when Notion returns nothing for Tachion. */
export function ShareGuide({
  what,
  creating = 'tracker',
  busy,
  onRefresh,
  children,
}: {
  what: 'database' | 'page';
  /** What goes in the page. */
  creating?: string;
  busy: boolean;
  onRefresh: () => void;
  children?: ReactNode;
}) {
  const kind = useTokenKind();
  const actions = (
    <div className="inline">
      <button type="button" className="ghost" disabled={busy} onClick={onRefresh}>
        Refresh now
      </button>
      {children}
    </div>
  );
  if (!kind) return null;
  if (kind === 'personal')
    return (
      <div className="share-guide" role="note">
        <p>
          <strong>Tachion didn’t find any {what}s in your Notion.</strong>
        </p>
        <p>
          {what === 'database'
            ? 'If you have a tracker, check that this token is for the workspace it’s in.'
            : `Make a page in Notion to keep the ${creating} in (e.g. “Job hunt”), then come back. The list refreshes by itself.`}
        </p>
        {actions}
      </div>
    );
  return (
    <div className="share-guide" role="note">
      <p>
        <strong>
          {what === 'database'
            ? 'Notion hasn’t shared any databases with Tachion yet.'
            : `Tachion can only create a ${creating} inside a page you share with it.`}
        </strong>
      </p>
      <ol>
        {what === 'database' ? (
          <li>In Notion, open your job tracker as a full page.</li>
        ) : (
          <li>
            In Notion, open the page to keep the {creating} in, or create one (e.g. “Job hunt”).
          </li>
        )}
        <li>
          Click <strong>•••</strong> at the top right, then <strong>Connections</strong>, and pick
          your connection by name. Confirm.
        </li>
        <li>Come back to this tab. The list refreshes by itself.</li>
      </ol>
      <p className="muted small">
        Or open your connection at notion.so/profile/integrations, go to <strong>Access</strong>,
        and choose the pages there.
      </p>
      {actions}
    </div>
  );
}

export function ShareHint({ what, onRefresh }: { what: string; onRefresh: () => void }) {
  const kind = useTokenKind();
  return (
    <p className="muted small">
      Don’t see it?{' '}
      {kind === 'personal'
        ? `The list shows the ${what}s edited most recently. Edit yours in Notion, then `
        : `In Notion, open the ${what}, click ••• → Connections and add your connection, then `}
      <button type="button" className="link-button" onClick={onRefresh}>
        refresh
      </button>
      .
    </p>
  );
}
