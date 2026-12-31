import { defineConfig } from 'wxt';
import { SHORTCUT_COMMANDS } from './lib/shortcut';
import { JOB_SITE_MATCHES } from './lib/sites';

/** web_accessible_resources only accepts origin patterns (path must be /*). */
const originPatterns = (patterns: string[]) => [
  ...new Set(patterns.map((p) => p.replace(/^([^:]+:\/\/[^/]+)\/.*$/, '$1/*'))),
];

// Production builds only talk to api.notion.com and api.anthropic.com. The e2e build sets
// WXT_NOTION_BASE and WXT_ANTHROPIC_BASE to a local mock server; that origin is added to
// host permissions only in that case.
const notionBase = process.env.WXT_NOTION_BASE;
const anthropicBase = process.env.WXT_ANTHROPIC_BASE;

export default defineConfig({
  // Keep the mock-backed e2e build apart from the real one.
  outDir: notionBase || anthropicBase ? (process.env.WXT_E2E_OUT ?? '.output/e2e') : '.output',
  manifest: {
    name: 'Tachion',
    description: 'Quick-note job applications into your Notion tracker, right from the posting.',
    permissions: ['storage', 'activeTab', 'scripting', 'system.display', 'tabs'],
    host_permissions: [
      'https://api.notion.com/*',
      'https://api.anthropic.com/*',
      ...[...new Set([notionBase, anthropicBase])].filter(Boolean).map((b) => `${b}/*`),
    ],
    action: {
      default_title: 'Quick note this application',
      default_popup: 'form.html',
    },
    commands: SHORTCUT_COMMANDS,
    // The job-site circle opens form.html in an iframe; only those sites may embed it.
    web_accessible_resources: [
      {
        resources: ['form.html'],
        matches: originPatterns([...JOB_SITE_MATCHES, ...(notionBase ? [`${notionBase}/*`] : [])]),
      },
    ],
  },
  hooks: {
    // The runtime-registered content script makes WXT add its `matches` to host
    // permissions. We inject it with activeTab instead, so drop the broad grant.
    'build:manifestGenerated': (_wxt, manifest) => {
      manifest.host_permissions = manifest.host_permissions?.filter(
        (p: string) => p !== '<all_urls>',
      );
      // e2e build: also show the circle on the mock server's fixture job page.
      if (notionBase) {
        for (const cs of manifest.content_scripts ?? []) {
          if (cs.matches?.includes(JOB_SITE_MATCHES[0]!)) cs.matches.push(`${notionBase}/job*`);
        }
      }
    },
  },
  vite: () => ({
    oxc: { jsx: { runtime: 'automatic' } },
    define: {
      'import.meta.env.WXT_NOTION_BASE': JSON.stringify(notionBase ?? ''),
      'import.meta.env.WXT_ANTHROPIC_BASE': JSON.stringify(anthropicBase ?? ''),
    },
  }),
});
