/**
 * Adds captured postings (scripts/capture-page.js) to the accuracy test as unconfirmed cases.
 *
 *   npm run eval:import                    every tachion-capture-*.json in ~/Downloads
 *   npm run eval:import -- <file> …        these files
 *   npm run eval:import -- --replace …     a posting that is already in the test, captured again
 *
 * Everything it writes is git-ignored: tests/eval/real/ and tests/eval/cases.local.json.
 * The pages are only parsed; no script in them runs and nothing is downloaded.
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Window } from 'happy-dom';
import { createViteServer } from 'vitest/node';

const root = join(import.meta.dirname, '..');
const evalDir = process.env.TACHION_EVAL_DIR || join(root, 'tests', 'eval');
const realDir = join(evalDir, 'real');
const casesFile = join(evalDir, 'cases.local.json');

const args = process.argv.slice(2);
const replace = args.includes('--replace');
const paths = args.filter((a) => a !== '--replace');

// Loads the extension's own code (TypeScript, "@/" imports) without a build.
const vite = await createViteServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { '@': root } },
});

try {
  const cap = (await vite.ssrLoadModule(
    '/tests/eval/capture.ts',
  )) as typeof import('../tests/eval/capture');
  const { mixReport } = (await vite.ssrLoadModule(
    '/tests/eval/cases.ts',
  )) as typeof import('../tests/eval/cases');
  type LocalCase = import('../tests/eval/cases').LocalCase;

  const optionsFile = ['options.local.json', 'options.json']
    .map((f) => join(evalDir, f))
    .find((f) => existsSync(f));
  const options = optionsFile ? JSON.parse(readFileSync(optionsFile, 'utf8')) : {};

  let cases: LocalCase[] = [];
  if (existsSync(casesFile)) {
    try {
      cases = JSON.parse(readFileSync(casesFile, 'utf8')) as LocalCase[];
      if (!Array.isArray(cases)) throw new Error('it must be a list');
    } catch (err) {
      // Never overwrite answers someone typed because of a stray comma.
      throw new Error(
        `${casesFile} can’t be read, so nothing was changed: ${(err as Error).message}`,
      );
    }
  }

  const downloads = join(homedir(), 'Downloads');
  const files = paths.length
    ? paths.map((p) => resolve(p))
    : existsSync(downloads)
      ? readdirSync(downloads)
          .filter((f) => cap.DOWNLOAD_NAME.test(f))
          .sort()
          .map((f) => join(downloads, f))
      : [];
  if (!files.length) console.log('No tachion-capture-*.json files in Downloads.');

  const parser = new new Window().DOMParser() as unknown as DOMParser;
  let failed = 0;
  for (const file of files) {
    const name = basename(file);
    try {
      if (!cap.DOWNLOAD_NAME.test(name)) throw new Error('not named like a capture');
      const info = lstatSync(file);
      if (!info.isFile()) throw new Error('not a regular file');
      if (info.size > cap.MAX_BYTES) throw new Error('too large');
      const capture = cap.parseCapture(readFileSync(file, 'utf8'));

      const at = cases.findIndex((c) => cap.samePosting(c.url, capture.url));
      const old = cases[at];
      if (old && !replace) {
        console.log(`skipped  ${name}: already in the test (--replace takes the new capture)`);
        continue;
      }
      const stored = cap.storedName(capture);
      if (cases.some((c) => c.capture === stored && c !== old))
        throw new Error('another posting has the same site and time');

      const doc = cap.parsePage(capture.html, parser);
      const draft = cap.draftCase(stored, capture, doc, options, cases);
      const next = old ? cases.with(at, { ...draft, set: old.set }) : [...cases, draft];

      mkdirSync(realDir, { recursive: true });
      writeFileSync(join(realDir, stored), JSON.stringify(capture));
      const temp = `${casesFile}.tmp`;
      writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`);
      renameSync(temp, casesFile);
      if (old && old.capture !== stored && cap.STORED_NAME.test(old.capture))
        rmSync(join(realDir, old.capture), { force: true });
      cases = next;

      console.log(`${old ? 'replaced' : 'added'}  ${stored} (${draft.site}, ${draft.set})`);
      for (const w of cap.parseWarnings(capture, doc)) console.log(`  warning: ${w}`);
    } catch (err) {
      failed++;
      console.log(`rejected ${name}: ${(err as Error).message}`);
    }
  }

  console.log(`\n${mixReport(cases)}`);
  if (cases.some((c) => c.confirmed !== true))
    console.log(
      `\nNext: open ${casesFile}, check each answer against the posting, replace every "?", then set "confirmed" to true.`,
    );
  if (failed) process.exitCode = 1;
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await vite.close();
}
