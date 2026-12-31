import { execSync } from 'node:child_process';
import { e2eBase, e2eOutDir, WORKERS } from './constants';

/**
 * Builds the extension with the Notion and Anthropic base URLs pointed at the local mock, once
 * per worker.
 */
export default function globalSetup() {
  for (let i = 0; i < WORKERS; i++) {
    const base = e2eBase(i);
    execSync('npx wxt build', {
      stdio: 'inherit',
      env: {
        ...process.env,
        WXT_NOTION_BASE: base,
        WXT_ANTHROPIC_BASE: base,
        WXT_E2E_OUT: e2eOutDir(i),
      },
    });
  }
}
