import { useEffect, useState, type FormEvent } from 'react';
import { browser } from 'wxt/browser';
import {
  buildSearches,
  getJobSearch,
  isTooLong,
  MAX_WORDS,
  POSTED,
  saveJobSearch,
  SEARCH_SITES,
  type JobSearch,
} from '@/lib/search';
import { Shell } from './App';

/** Position and location in, Google search over the applicant systems out. */
export function FindJobs() {
  const [search, setSearch] = useState<JobSearch | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void getJobSearch().then(setSearch);
  }, []);

  if (!search) return <Shell>{null}</Shell>;

  const set = (patch: Partial<JobSearch>) => {
    const next = { ...search, ...patch };
    setSearch(next);
    setError('');
    // Saved as you type: the popup closes as soon as the results open.
    void saveJobSearch(next).catch(() => {});
  };
  const searches = buildSearches(search);
  const [first] = searches;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (first) void browser.tabs.create({ url: first.url });
    else setError(search.sites.length ? 'Type a position first.' : 'Pick at least one job site.');
  };

  return (
    <Shell>
      <form onSubmit={submit}>
        <label className="field">
          <span className="label">Position</span>
          <input
            autoFocus
            placeholder="data analyst, business analyst"
            value={search.positions}
            onChange={(e) => set({ positions: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="label">Location</span>
          <input
            placeholder="Los Angeles, San Francisco"
            value={search.locations}
            onChange={(e) => set({ locations: e.target.value })}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={search.remote}
            onChange={(e) => set({ remote: e.target.checked })}
          />
          Include remote
        </label>
        <label className="field">
          <span className="label">Keywords (optional)</span>
          <input
            placeholder="entry level, -senior"
            value={search.keywords}
            onChange={(e) => set({ keywords: e.target.value })}
          />
        </label>

        <div className="field">
          <span className="label">Posted</span>
          <div className="segmented" role="radiogroup" aria-label="Posted">
            {POSTED.map((p) => (
              <button
                key={p.label}
                type="button"
                role="radio"
                aria-checked={search.posted === p.value}
                className={search.posted === p.value ? 'on' : ''}
                onClick={() => set({ posted: p.value })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field" role="group" aria-label="Job sites">
          <span className="label">Job sites</span>
          <div className="site-checks">
            {SEARCH_SITES.map(({ name }) => (
              <label key={name} className="check">
                <input
                  type="checkbox"
                  checked={search.sites.includes(name)}
                  onChange={(e) =>
                    set({
                      sites: e.target.checked
                        ? [...search.sites, name]
                        : search.sites.filter((s) => s !== name),
                    })
                  }
                />
                {name}
              </label>
            ))}
          </div>
        </div>

        {first && (
          <div className="query" aria-label="Google search">
            {first.query}
          </div>
        )}
        {first && isTooLong(first) && (
          <div className="note warn">
            Google ignores everything past {MAX_WORDS} words. Use fewer positions, locations or
            keywords.
          </div>
        )}
        {searches.length > 1 && (
          <div className="note">
            Too long for one Google search, so the sites are split up:
            <ul className="search-parts">
              {searches.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.sites.join(', ')}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && (
          <div className="note error" role="alert">
            {error}
          </div>
        )}

        <footer className="actions">
          <button type="submit" className="primary">
            {searches.length > 1 ? `Search Google (1 of ${searches.length})` : 'Search Google'}
          </button>
        </footer>
      </form>
    </Shell>
  );
}
