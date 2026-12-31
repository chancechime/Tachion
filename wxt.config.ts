import { defineConfig, type UserManifest } from 'wxt';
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

/**
 * Public half of a key pair (the private half was thrown away; loading unpacked never needs it).
 * Chrome derives the extension ID from it, so the ID, and the settings stored under it, stay the
 * same whichever folder Tachion is loaded from: inggoplijmejjdmjoalodknmnkppcafc.
 */
const CHROMIUM_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvZtZ/AgYccb0om4qNXJGOQ30xG3ALhADpkE/ivZx4WD0BSXbIxCAZ8KYFNZ5umKAb8Mp8DyeQ0tiwp5EV/bY3Q+nqhCaU2bY/R1eIj4M9+tURlqd1ycCCN8fEzlrRlabD6a9At/sdJurKi/hLKTEiD2gd/hP9UOHM2dDTsLoF9PIf+SpgN6XzRBiS03/5bqboQXnNiHKYvFsgsRhjGNnr493Nfl5Xq1hO7VwFIBoVgS8kdi/RN6Lzs5lty0O6NeSlu5DLK0cOGRUBVFFUBUG6l2uLqhAB2CyYwAeixz1mR6cbirTahunzbranEDTdHo/d608Q2r0g3HmOxE/957RkwIDAQAB';

/** Firefox's ID, minimum version, and what the add-on sends out (to Notion and Anthropic only). */
const FIREFOX_SETTINGS = {
  gecko: {
    id: 'tachion@chancechime.github.io',
    // First version with the built-in data consent that data_collection_permissions relies on.
    strict_min_version: '140.0',
    data_collection_permissions: {
      required: ['websiteContent', 'browsingActivity', 'personallyIdentifyingInfo'],
    },
  },
} satisfies UserManifest['browser_specific_settings'];

export default defineConfig({
  // Keep the mock-backed e2e build apart from the real one.
  outDir: notionBase || anthropicBase ? (process.env.WXT_E2E_OUT ?? '.output/e2e') : '.output',
  manifest: ({ browser }) => ({
    ...(browser === 'firefox'
      ? { browser_specific_settings: FIREFOX_SETTINGS }
      : { key: CHROMIUM_KEY }),
    name: 'Tachion',
    description: 'Quick-note job applications into your Notion tracker, right from the posting.',
    permissions: [
      'storage',
      'activeTab',
      'scripting',
      'tabs',
      ...(browser === 'firefox' ? [] : ['system.display']),
    ],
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
  }),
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
