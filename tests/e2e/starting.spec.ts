import { expect, test, type Page } from '@playwright/test';
import { db, editLayout, setupExtension, tile } from './harness';

/** Undo for layout changes, the one-time offer of the visual layout, and target sizes. */

const { env, setDatabases, storedSettings, openForm } = setupExtension();
const VISUAL = { salary: 'full', stage: 'full', followUp: 'tall' };
const stored = async () => (await storedSettings()).databases[0]!;
const undo = (form: Page) => form.getByRole('button', { name: 'Undo' });
const offer = (form: Page) => form.getByRole('button', { name: 'Try the visual layout' });

test('Undo puts back order, sizes and hidden fields after Reset', async () => {
  const before = {
    fieldOrder: ['tier', 'salary', 'role'],
    sizes: { salary: 'tall' },
    hidden: ['notes'],
  };
  await setDatabases([db(before)]);
  const form = await openForm('/job?id=undo-reset');
  await editLayout(form);
  const first = tile(form, /,/).first();
  await form.getByRole('button', { name: 'Reset layout' }).click();
  await expect.poll(async () => (await stored()).sizes).toEqual(VISUAL);
  // Resetting twice keeps the way back.
  await form.getByRole('button', { name: 'Reset layout' }).click();
  await undo(form).click();
  await expect(first).toHaveAccessibleName(/^Tier/);
  await expect.poll(stored).toMatchObject(before);
  await expect(undo(form)).toHaveCount(0);
  await form.close();
});

test('Undo brings back a hidden field, by mouse and with the keyboard', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=undo-hide');
  await editLayout(form);
  const salary = tile(form, 'Salary, Half');
  const hide = async () => {
    await salary.click();
    await form.getByRole('button', { name: 'Hide Salary' }).click();
    await expect(salary).toHaveCount(0);
  };
  await hide();
  await undo(form).click();
  await expect(salary).toBeFocused();

  await hide();
  await form.keyboard.press('ControlOrMeta+z');
  await expect(salary).toBeFocused();
  await expect.poll(async () => (await stored()).hidden).toEqual([]);

  // A change made after hiding stays; and Undo is still there after Done.
  await hide();
  await tile(form, /^Contact/).press('2');
  await form.getByRole('button', { name: 'Done' }).click();
  await undo(form).click();
  await expect.poll(stored).toMatchObject({ hidden: [], sizes: { contact: 'full' } });
  await form.close();
});

test('Undo leaves after 5 seconds, but not while the pointer is on it', async () => {
  await setDatabases([db()]);
  const form = await openForm('/job?id=undo-time');
  await form.clock.install();
  await editLayout(form);
  await form.getByRole('button', { name: 'Reset layout' }).click();
  await undo(form).hover();
  await form.clock.runFor(20_000);
  await expect(undo(form)).toBeVisible();
  await form.mouse.move(5, 5);
  await form.clock.runFor(4_800);
  await expect(undo(form)).toBeVisible();
  await form.clock.runFor(400);
  await expect(undo(form)).toHaveCount(0);
  await form.close();
});

test('an existing install is offered the visual layout once', async () => {
  await setDatabases([db({ hidden: ['tier'] })]);
  let form = await openForm('/job?id=offer');
  await offer(form).click();
  await expect(form.locator('.pay-bar')).toBeVisible();
  await expect.poll(stored).toMatchObject({ sizes: VISUAL, hidden: ['tier'], fieldOrder: [] });
  await expect(undo(form)).toBeFocused();
  await undo(form).click();
  await expect.poll(async () => (await stored()).sizes).toEqual({});
  await expect(offer(form)).toHaveCount(0);
  await form.close();
  form = await openForm('/job?id=offer-again');
  await expect(offer(form)).toHaveCount(0);
  await form.close();

  await setDatabases([db()]);
  form = await openForm('/job?id=offer-no');
  await form.getByRole('button', { name: 'No thanks' }).click();
  await expect.poll(async () => (await storedSettings()).layoutOffer).toBe('done');
  await expect(offer(form)).toHaveCount(0);
  expect((await stored()).sizes ?? {}).toEqual({});
  await form.close();
});

test('no offer once a size was changed, in a new install, or with nothing to change', async () => {
  for (const [id, sizes, extra] of [
    ['changed', { salary: 'tall' }, {}],
    ['new', VISUAL, { layoutOffer: 'done' }],
    // None of the fields it changes is in the form.
    ['nothing', {}, { hidden: ['salary', 'stage', 'followUp'] }],
  ] as const) {
    const { hidden = [], ...settings } = extra as { hidden?: string[] };
    await setDatabases([db({ sizes, hidden })], settings);
    const form = await openForm(`/job?id=offer-${id}`);
    await expect(form.getByRole('button', { name: 'Edit layout' })).toBeVisible();
    await expect(offer(form)).toHaveCount(0);
    await form.close();
  }
});

for (const [pointer, min] of [
  ['mouse', 24],
  ['touch', 44],
] as const) {
  test(`steps, chips and corners are at least ${min}px for ${pointer}`, async () => {
    await setDatabases([
      db({ sizes: { ...VISUAL, role: 'tall', city: 'tall', dateApplied: 'tall' } }),
    ]);
    const form = await openForm(`/job?id=target-${pointer}`);
    if (pointer === 'touch') {
      const cdp = await env.context.newCDPSession(form);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 400,
        height: 600,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await expect
        .poll(() => form.evaluate(() => matchMedia('(pointer: coarse)').matches))
        .toBe(true);
    }
    const small = (selector: string) =>
      form.locator(selector).evaluateAll(
        (els, px) => ({
          count: els.length,
          small: els
            .map((el) => ({
              el,
              w: (el as HTMLElement).offsetWidth,
              h: (el as HTMLElement).offsetHeight,
            }))
            .filter(({ w, h }) => w < px || h < px)
            .map(({ el, w, h }) => `${el.className} ${el.textContent} ${w}x${h}`),
        }),
        min,
      );
    const inForm = await small('button.step, .pick, .fields .segmented button');
    expect(inForm.count).toBeGreaterThan(8);
    expect(inForm.small).toEqual([]);
    await editLayout(form);
    const corners = await small('.tile-corner');
    expect(corners.count).toBeGreaterThan(8);
    expect(corners.small).toEqual([]);
    await form.close();
  });
}
