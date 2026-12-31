import { useEffect, type ReactNode } from 'react';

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
          your integration by name. Confirm.
        </li>
        <li>Come back to this tab. The list refreshes by itself.</li>
      </ol>
      <p className="muted small">
        Or open your integration at notion.so/profile/integrations, go to <strong>Access</strong>,
        and choose the pages there.
      </p>
      <div className="inline">
        <button type="button" className="ghost" disabled={busy} onClick={onRefresh}>
          Refresh now
        </button>
        {children}
      </div>
    </div>
  );
}

export function ShareHint({ what, onRefresh }: { what: string; onRefresh: () => void }) {
  return (
    <p className="muted small">
      Don’t see it? In Notion, open the {what}, click ••• → Connections and add your integration,
      then{' '}
      <button type="button" className="link-button" onClick={onRefresh}>
        refresh
      </button>
      .
    </p>
  );
}
