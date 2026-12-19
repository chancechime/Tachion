import { execSync } from 'node:child_process';
import { E2E_BASE } from './constants';

/** Builds the extension with the Notion and Anthropic base URLs pointed at the local mock. */
export default function globalSetup() {
  execSync('npx wxt build', {
    stdio: 'inherit',
    env: { ...process.env, WXT_NOTION_BASE: E2E_BASE, WXT_ANTHROPIC_BASE: E2E_BASE },
  });
}
