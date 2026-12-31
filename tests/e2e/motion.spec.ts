import { expect, test, type Page } from '@playwright/test';
import { dateIn, db, editLayout, field, setupExtension, tile } from './harness';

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
  await expect(form.getByRole('button', { name: 'Edit layout' })).toBeVisible();
  // Opened and grabbed in one go, so the entrance is certainly still playing.
  const off = await form.evaluate(async () => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Edit layout')!.click();
    await new Promise(requestAnimationFrame);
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

/** Runs `act` in the page and lists what plays right after, by class name. */
const playing = (form: Page) =>
  form.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(r));
    return document.getAnimations().map((a) => {
      const effect = a.effect as KeyframeEffect;
      const { duration, delay } = effect.getComputedTiming();
      return { on: String((effect.target as Element).className), ms: Number(duration), delay };
    });
  });

test('picking a stage or date moves the marker; opening the form doesn’t', async () => {
  await setDatabases([db({ sizes: { stage: 'full', followUp: 'tall' } })]);
  const form = await openForm('/job?id=m-values');
  expect((await playing(form)).filter((a) => /track|node|marker|tier/.test(a.on))).toEqual([]);
  await form.getByRole('radio', { name: 'Offer' }).dispatchEvent('click');
  const stage = await playing(form);
  expect(stage).toContainEqual({ on: 'track-fill', ms: 200, delay: 0 });
  expect(stage).toContainEqual({ on: 'node', ms: 200, delay: 90 });
  await field(form, 'Follow-up').getByRole('button', { name: 'In 14 days' }).dispatchEvent('click');
  expect(await playing(form)).toContainEqual({ on: 'day-marker', ms: 220, delay: 0 });
  await expect(form.getByLabel('Follow-up')).toHaveValue(dateIn(14));
  await form.close();
});

test('the pay bar draws once, when the pay is first known', async () => {
  await setDatabases([db({ sizes: { salary: 'full' } })]);
  let form = await openForm('/not-a-job?id=m-pay');
  const drawing = async () =>
    (await playing(form)).filter((a) => a.on === 'pay-fill' && a.ms === 300).length;
  const notes = form.getByLabel('Notes');
  await notes.fill('Good team');
  await settled(form);
  await notes.fill('Pay: $95k–$120k');
  expect(await drawing()).toBe(1);
  await settled(form);
  await notes.fill('Good team');
  await notes.fill('Pay: $90k–$120k');
  expect(await drawing()).toBe(0);
  await form.waitForTimeout(100);
  await form.close();
  // A restored draft already knows the pay.
  form = await openForm('/not-a-job?id=m-pay');
  await expect(form.locator('.pay-bar')).toBeVisible();
  expect(await drawing()).toBe(0);
  await form.close();
});

test('values Claude fills fade in one after another', async () => {
  await setDatabases([db()], { anthropicKey: 'test-key', claudeAuto: false });
  env.mock.claude = {
    status: 200,
    output: {
      company: 'Contoso',
      role: 'Product Manager',
      city: 'Seattle',
      work_type: 'Remote',
      salary_yearly: 120000,
      base: 'PRODUCT',
      notes: 'Pay: $120,000 - $140,000 per year',
    },
  };
  const form = await openForm('/job-plain?id=m-claude');
  const delays = await form.evaluate(async () => {
    const seen = new Map<string, number>();
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const key = this.closest('[data-field]')?.getAttribute('data-field');
      const { duration, delay } = args[1] as KeyframeAnimationOptions;
      if (key && duration === 150) seen.set(key, delay!);
      return original.apply(this, args);
    };
    [...document.querySelectorAll('button')]
      .find((b) => b.textContent === 'Fill with Claude')!
      .click();
    while (!document.querySelector('.ai-badge')) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50));
    return [...seen];
  });
  expect(delays.map(([key]) => key).slice(0, 3)).toEqual(['company', 'role', 'workType']);
  expect(delays.map(([, delay]) => delay).slice(0, 3)).toEqual([0, 30, 60]);
  await form.close();
});

test('Saved: the check draws on the first save of the day, and is just there on the second', async () => {
  await setDatabases([db()]);
  for (const [id, full] of [
    ['m-saved-1', true],
    ['m-saved-2', false],
  ] as const) {
    const form = await openForm(`/job?id=${id}`);
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    const open = form.getByRole('link', { name: 'Open in Notion' });
    await expect(open).toBeVisible();
    // Nothing covers it while the mark plays.
    await open.click({ trial: true, timeout: 1000 });
    await expect(form.locator('.saved-mark')).toBeVisible();
    await expect(form.locator('.saved-mark.full')).toHaveCount(full ? 1 : 0);
    await form.close();
  }
});
