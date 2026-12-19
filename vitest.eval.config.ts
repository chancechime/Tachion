import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

/** Calls the real Claude API. Not part of `npm test` or CI. */
export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'happy-dom',
    include: ['tests/eval/**/*.eval.ts'],
    // Print the score tables even when the run passes.
    silent: false,
  },
});
