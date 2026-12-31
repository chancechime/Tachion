import { expect, test, type Page } from '@playwright/test';
import { db, editLayout, setupExtension, tile } from './harness';

/** Motion while arranging the form. Durations and curves come from the tokens in form.css. */
const { env, setDatabases, openForm, storedSettings } = setupExtension();

interface Running {
  on: string;
  ms: number;
  props: string[];
}

/**
 * Presses the button with this name (or a key on the focused tile) and lists the animations
 * running right after, with the properties they change.
 */
const after = (form: Page, action: { press?: string; key?: string }) =>
  form.evaluate(async ({ press, key }): Promise<Running[]> => {
    if (press)
      [...document.querySelectorAll<HTMLElement>('button')]
        .find((b) => (b.getAttribute('aria-label') ?? b.textContent) === press)!
        .click();
    else
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: key!, bubbles: true }),
      );
    await new Promise((r) => requestAnimationFrame(r));
    return document.getAnimations().map((a) => {
      const effect = a.effect as KeyframeEffect;
      const frames = effect.getKeyframes();
      const props = Object.keys(frames[0]!).filter(
        (p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p),
      );
      return {
        on: String((effect.target as Element).className),
        ms: Number(effect.getComputedTiming().duration),
        props,
      };
    });
  }, action);

/** Waits until nothing moves. */
const settled = (form: Page) =>
  form.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));

test('resizing stretches the background and slides the rest, with transform and opacity only', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-resize');
  await editLayout(form);
  await settled(form);
  await tile(form, 'Salary, Half').click();
  await settled(form);
  const running = await after(form, { press: 'Tall' });
  expect(running).toContainEqual({ on: 'tile-bg', ms: 220, props: ['transform'] });
  expect(running.some((a) => a.on.startsWith('tile ') && a.ms === 220)).toBe(true);
  for (const a of running)
    for (const p of a.props) expect(['transform', 'opacity'], a.on).toContain(p);
  await form.close();
});

test('reduced motion: nothing slides or grows, in edit mode or on the way in and out', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-reduced');
  await form.emulateMedia({ reducedMotion: 'reduce' });
  const still = (running: Running[]) => {
    expect(running.filter((a) => a.props.includes('transform'))).toEqual([]);
    for (const a of running) expect(a.ms).toBeLessThanOrEqual(120);
  };
  still(await after(form, { press: 'Edit layout' }));
  await tile(form, 'Salary, Half').click();
  still(await after(form, { press: 'Tall' }));
  still(await after(form, { key: 'ArrowUp' }));
  still(await after(form, { press: 'Hide Salary' }));
  still(await after(form, { press: 'Done' }));
  await form.close();
});

test('another size pressed halfway wins', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-twice');
  await editLayout(form);
  await tile(form, 'Salary, Half').click();
  await after(form, { press: 'Tall' });
  await after(form, { press: 'Full row' });
  await settled(form);
  await expect(tile(form, 'Salary, Full row')).toBeVisible();
  const [box, bg] = await tile(form, 'Salary, Full row').evaluate((el) =>
    [el, el.querySelector('.tile-bg')!].map((e) => {
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map(Math.round);
    }),
  );
  expect(bg).toEqual(box);
  await expect.poll(async () => (await storedSettings()).databases[0]!.sizes.salary).toBe('full');
  await form.close();
});

test('a move during a move continues from where the tile is', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-interrupt');
  await editLayout(form);
  await settled(form);
  const jump = await form.evaluate(async () => {
    const el = document.querySelector<HTMLElement>('.tile[data-field=workType]')!;
    const press = (key: string) =>
      document
        .querySelector('.tile[data-field=role]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    press('ArrowDown');
    await new Promise((r) => setTimeout(r, 40));
    // Reading the box twice in one frame: only the second change can move it.
    const before = el.getBoundingClientRect().top;
    press('ArrowUp');
    await Promise.resolve();
    return { by: Math.abs(el.getBoundingClientRect().top - before), before };
  });
  expect(jump.by).toBeLessThan(3);
  await form.close();
});

test('held-down arrow keys move tiles without animating', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-repeat');
  await editLayout(form);
  await settled(form);
  const running = await form.evaluate(async () => {
    document
      .querySelector('.tile[data-field=role]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', repeat: true, bubbles: true }),
      );
    await new Promise((r) => requestAnimationFrame(r));
    return document.querySelector('.tile-grid')!.getAnimations({ subtree: true }).length;
  });
  expect(running).toBe(0);
  await expect(tile(form, /,/).nth(1)).toHaveAccessibleName('Position/Role, Full row');
  await form.close();
});

test('leaving: the form works at once, while the panel is still on its way out', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-leave');
  await editLayout(form);
  await settled(form);
  const state = await form.evaluate(() => {
    const panel = document.querySelector('.layout-panel')!.getBoundingClientRect();
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Done')!.click();
    const leaving = document.querySelector('.layout-panel');
    const hit = document.elementFromPoint(panel.left + 40, panel.top + 20);
    const contact = document.querySelector<HTMLInputElement>('[aria-label="Contact"]');
    contact?.focus();
    return {
      leaving: !!leaving,
      covered: !!leaving?.contains(hit),
      typing: document.activeElement === contact,
    };
  });
  expect(state).toEqual({ leaving: true, covered: false, typing: true });
  await form.keyboard.type('Sam');
  await expect(form.getByLabel('Contact')).toHaveValue('Sam');
  await expect(form.locator('.layout-panel')).toHaveCount(0);
  await form.close();
});

test('a picked-up tile lifts, follows the pointer exactly and lands', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-lift');
  await editLayout(form);
  await settled(form);
  const city = tile(form, 'City, Full row');
  const from = (await city.boundingBox())!;
  const x = from.x + 60;
  const y = from.y + 20;
  await form.mouse.move(x, y);
  await form.mouse.down();
  await form.mouse.move(x + 6, y + 6);
  await form.mouse.move(x + 20, y + 10);
  await settled(form);
  const held = (await city.boundingBox())!;
  expect(held.width / from.width).toBeCloseTo(1.03, 2);
  // Its center moved as far as the pointer did.
  expect(held.x + held.width / 2 - (from.x + from.width / 2)).toBeCloseTo(20, 0);
  await expect(city.locator('.tile-shadow')).toHaveCSS('opacity', '1');
  await form.mouse.up();
  await settled(form);
  expect((await city.boundingBox())!).toEqual(from);
  await expect(city.locator('.tile-shadow')).toHaveCSS('opacity', '0');
  await form.close();
});

test('a tile grabbed while edit mode is still opening follows the pointer', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=m-early');
  await form.getByRole('button', { name: 'Edit layout' }).click();
  // Dispatched in one go, so the entrance is certainly still playing.
  const off = await form.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.tile[data-field=city]')!;
    const entering = el.getAnimations().length;
    const r = el.getBoundingClientRect();
    const at = { x: r.left + 60, y: r.top + 20 };
    const fire = (target: EventTarget, type: string, dx: number, dy: number) =>
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          clientX: at.x + dx,
          clientY: at.y + dy,
        }),
      );
    fire(el, 'pointerdown', 0, 0);
    fire(window, 'pointermove', 5, 3);
    fire(window, 'pointermove', 20, 6);
    const now = el.getBoundingClientRect();
    const by = now.left + now.width / 2 - (r.left + r.width / 2);
    fire(window, 'pointerup', 20, 6);
    return { entering, by };
  });
  expect(off.entering).toBeGreaterThan(0);
  expect(off.by).toBeCloseTo(20, 0);
  await form.close();
});

test('opening the form and switching trackers don’t animate', async () => {
  await setDatabases([db(), db({}, 'ds-foreign', 'Applications')]);
  const form = await openForm('/job?id=m-open');
  const moving = () =>
    form.evaluate(
      () =>
        document.getAnimations().filter((a) => {
          const target = (a.effect as KeyframeEffect).target as Element;
          return !!target.closest('.fields, .tile-grid');
        }).length,
    );
  expect(await moving()).toBe(0);
  await editLayout(form);
  await settled(form);
  await form.getByRole('combobox', { name: 'Database' }).selectOption('ds-foreign');
  await expect(tile(form, /^Tier/)).toHaveCount(0);
  expect(await moving()).toBe(0);
  expect(env.mock.created).toHaveLength(0);
  await form.close();
});
