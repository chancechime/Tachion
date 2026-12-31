import { defineConfig } from '@playwright/test';
import { WORKERS } from './tests/e2e/constants';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 30_000,
  // Test files run side by side; tests within a file share a browser and run in order.
  workers: WORKERS,
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'retain-on-failure' },
});
