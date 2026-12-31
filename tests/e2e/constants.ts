import { resolve } from 'node:path';

/** Each worker has its own mock server port, and an extension build that talks to it. */
export const WORKERS = 2;
export const e2ePort = (index: number) => 4319 + index;
export const e2eBase = (index: number) => `http://127.0.0.1:${e2ePort(index)}`;
/** Output folder of a worker's build, from the project root. */
export const e2eOutDir = (index: number) => `.output/e2e${index || ''}`;

const index = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
export const E2E_PORT = e2ePort(index);
export const E2E_BASE = e2eBase(index);
export const EXT_PATH = resolve(import.meta.dirname, '../..', e2eOutDir(index), 'chrome-mv3');
