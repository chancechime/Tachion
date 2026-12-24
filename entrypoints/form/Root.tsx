import { useEffect, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { isSearchPage } from '@/lib/search';
import { activeTracker, getSettings } from '@/lib/storage';
import { App, targetTabId, ViewContext } from './App';
import { FindJobs } from './FindJobs';

/** On Google or a new tab there is no posting to log, so the form opens on the job search. */
async function startsOnSearch(): Promise<boolean> {
  const settings = await getSettings();
  // Not set up yet: show the setup prompt first.
  if (!settings.notionToken || !activeTracker(settings)) return false;
  const id = await targetTabId();
  return id !== undefined && isSearchPage((await browser.tabs.get(id)).url);
}

export function Root() {
  const [finding, setFinding] = useState<boolean | null>(null);
  /** Once opened, the form stays mounted: switching must not reread the page or ask Claude again. */
  const [formOpened, setFormOpened] = useState(false);

  useEffect(() => {
    void startsOnSearch()
      .catch(() => false)
      .then(setFinding);
  }, []);
  useEffect(() => {
    if (finding === false) setFormOpened(true);
  }, [finding]);

  const view = useMemo(
    () => ({ finding: finding === true, toggle: () => setFinding((f) => !f) }),
    [finding],
  );
  if (finding === null) return null;
  return (
    <ViewContext.Provider value={view}>
      {finding && <FindJobs />}
      {(formOpened || !finding) && (
        <div hidden={finding}>
          <App />
        </div>
      )}
    </ViewContext.Provider>
  );
}
