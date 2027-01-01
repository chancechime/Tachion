import { TOKENS_URL } from '@/lib/notion';

const CONNECTIONS_URL = 'https://www.notion.so/profile/integrations';

/** How to get a Notion token. `compact`: folded away, for people who are already set up. */
export function TokenGuide({ compact = false }: { compact?: boolean }) {
  const personal = (
    <>
      <ol className="how">
        <li>
          Open{' '}
          <a href={TOKENS_URL} target="_blank" rel="noreferrer">
            notion.so/developers/tokens
          </a>{' '}
          and click <strong>New token</strong>.
        </li>
        <li>
          Name it Tachion, turn on <strong>Notion API</strong>, and set it to expire in 1 year.
        </li>
        <li>
          Click <strong>Create token</strong>, copy it, and paste it {compact ? 'above' : 'below'}.
        </li>
      </ol>
      <p className="muted small">
        This token can reach everything you can in Notion. Tachion uses it to list your databases
        and pages, and to work in the ones you choose. Notion ends it after a year at most; then you
        paste a new one.
      </p>
    </>
  );
  return (
    <div className="token-guide">
      {compact ? (
        <details>
          <summary>Get a new token</summary>
          {personal}
        </details>
      ) : (
        personal
      )}
      <details>
        <summary>Limit Tachion to pages you pick</summary>
        <p className="muted small">
          An internal connection only sees what you share with it, and its token doesn’t expire. You
          need to own the workspace.
        </p>
        <ol className="how">
          <li>
            Open{' '}
            <a href={CONNECTIONS_URL} target="_blank" rel="noreferrer">
              notion.so/profile/integrations
            </a>{' '}
            and create an <strong>internal</strong> connection for your workspace.
          </li>
          <li>Under Capabilities keep Read, Update and Insert content.</li>
          <li>Copy its token and paste it {compact ? 'above' : 'below'}.</li>
          <li>
            In Notion, open your tracker, click <strong>•••</strong> → <strong>Connections</strong>,
            and add it.
          </li>
        </ol>
      </details>
    </div>
  );
}
