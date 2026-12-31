import { beforeEach, expect, it, vi } from 'vitest';

/**
 * The form, the options page and the background each run their own copy of lib/storage, so a
 * queue inside one copy can't stop another from writing over its change. The browser's locks can;
 * the test environment has none, so this stands in for them.
 */
const store = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock('wxt/browser', () => {
  const later = () => new Promise((r) => setTimeout(r, 1));
  return {
    browser: {
      storage: {
        local: {
          get: async (key: string) => {
            await later();
            return { [key]: structuredClone(store.data[key]) };
          },
          set: async (items: object) => {
            await later();
            Object.assign(store.data, structuredClone(items));
          },
        },
      },
    },
  };
});

let last: Promise<unknown> = Promise.resolve();
vi.stubGlobal('navigator', {
  locks: {
    request: (_name: string, fn: () => Promise<unknown>) => {
      const next = last.then(fn);
      last = next.catch(() => {});
      return next;
    },
  },
});

const copy = async () => {
  vi.resetModules();
  return import('@/lib/storage');
};

beforeEach(() => {
  store.data = { settings: { databases: [{ dataSourceId: 'a', title: 'A' }], activeDb: 'a' } };
});

it('keeps both changes when two pages write settings at the same time', async () => {
  const form = await copy();
  const background = await copy();
  await Promise.all([
    form.updateTracker('a', { sizes: { salary: 'tall' } }),
    background.updateTracker('a', { map: { company: 'Company ' } }),
  ]);
  const [db] = (await form.getSettings()).databases;
  expect(db).toMatchObject({ sizes: { salary: 'tall' }, map: { company: 'Company ' } });
});
