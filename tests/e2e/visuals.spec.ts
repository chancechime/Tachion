import { expect, test } from '@playwright/test';
import { dateIn, db, editLayout, field, setupExtension, tile } from './harness';

/** What each tile draws. */
const { env, setDatabases, openForm } = setupExtension();

test('tiles have one icon each, Notion’s colors as dots, and say what to add', async () => {
  await setDatabases([db({ sizes: { source: 'tall' } })]);
  const form = await openForm('/job?id=look');
  const fields = form.locator('.fields > .field');
  await expect(fields).toHaveCount(13);
  await expect(fields.locator('.field-icon')).toHaveCount(13);

  // Applied is blue in the mock; the dot follows the value.
  const stage = field(form, 'Stage');
  await expect(stage.locator('.dot')).toHaveClass(/\bdot-blue\b/);
  await form.getByLabel('Stage').selectOption('Offer ');
  await expect(stage.locator('.dot')).toHaveClass(/\bdot-green\b/);
  await form.getByLabel('Stage').selectOption('');
  await expect(stage.locator('.dot')).toHaveCount(0);
  await expect(form.getByLabel('Stage').locator('option:checked')).toHaveText('Add stage');
  // Buttons have a dot each.
  await expect(field(form, 'Source').locator('.dot')).toHaveCount(6);

  await field(form, 'City')
    .getByRole('button', { name: /^Remove/ })
    .click();
  await expect(form.getByPlaceholder('Add city')).toBeVisible();
  await form.getByLabel('Salary').fill('');
  await expect(form.getByPlaceholder('Add salary')).toBeVisible();
  await form.getByLabel('Salary').fill('95000');
  await expect(form.getByLabel('Salary')).toHaveCSS('font-size', '16px');

  // Edit mode shows the same icons and dots.
  await editLayout(form);
  await expect(form.locator('.tile .field-icon')).toHaveCount(13);
  await expect(tile(form, 'Resume, Half').locator('.dot')).toHaveCount(1);
  await form.close();
});

test('a column gone from Notion says so in its tile', async () => {
  await setDatabases([
    db({ map: { company: 'Company ', link: 'Link', salary: 'Old pay', tier: 'Tier' } }),
  ]);
  const form = await openForm('/job?id=gone');
  const salary = field(form, 'Salary');
  await expect(salary).toContainText('Column is gone');
  await expect(salary.getByRole('button', { name: 'Fix in options' })).toBeVisible();
  await expect(form.getByLabel('Salary')).toHaveCount(0);
  await expect(field(form, 'Tier')).not.toContainText('gone');
  await form.close();
});

test('Salary: a pay bar for yearly dollars, plain text for anything else', async () => {
  await setDatabases([db({ sizes: { salary: 'full' } })]);
  const form = await openForm('/job?id=pay-bar');
  const salary = field(form, 'Salary');
  const notes = form.getByLabel('Notes');
  await form.getByLabel('Salary').fill('95000');
  await notes.fill('Pay: $95k–$120k');
  await expect(salary.getByRole('img', { name: '$95,000 to $120,000 a year' })).toBeVisible();
  await expect(form.getByLabel('Posting’s lowest pay')).toHaveValue('$95,000');
  await expect(form.getByLabel('Posting’s highest pay')).toHaveValue('$120,000');
  await expect(salary).toContainText('$75k');
  // A narrow range is a bar too, not a dot.
  await form.getByLabel('Salary').fill('72000');
  await notes.fill('Pay: $72k–$73k');
  await expect(salary.locator('.pay-ends')).toHaveText('$70k$75k');
  await expect
    .poll(async () => (await salary.locator('.pay-fill').boundingBox())!.width)
    .toBeGreaterThan(30);
  await notes.fill('Pay: $95,000');
  await expect(salary.getByRole('img', { name: '$95,000 a year' })).toBeVisible();
  for (const other of ['$24–$28/hour', 'CAD 80,000']) {
    await notes.fill(`Pay: ${other}`);
    await expect(salary.getByRole('img', { name: /a year/ })).toHaveCount(0);
    await expect(salary).toContainText(other);
  }
  await notes.fill('Good team');
  await expect(salary.locator('.pay-bar')).toHaveCount(0);
  await form.close();
});

test('Salary: the amount is the headline, and a click anywhere on the tile edits it', async () => {
  for (const size of ['half', 'full', 'tall']) {
    await setDatabases([db({ sizes: { salary: size } })]);
    const form = await openForm(`/job?id=pay-${size}`);
    await form.getByLabel('Notes').fill('Pay: $95k–$120k\nBenefits: medical\nSchedule: Full-time');
    const salary = field(form, 'Salary');
    const amount = form.getByLabel('Salary');
    await salary.scrollIntoViewIfNeeded();
    const box = (await salary.boundingBox())!;
    const spots = [
      [0.2, 0.15],
      [0.5, 0.5],
      [0.85, 0.6],
      [0.3, 0.92],
    ] as const;
    for (const [i, [x, y]] of spots.entries()) {
      await amount.blur();
      const position = { x: box.width * x, y: box.height * y };
      // The posting's lowest and highest pay have boxes of their own. Where they sit depends on
      // the computer's fonts, so a spot can fall on one.
      const onRange = await form.evaluate(
        ([px, py]) => !!document.elementFromPoint(px!, py!)?.closest('.pay-range input'),
        [box.x + position.x, box.y + position.y],
      );
      if (onRange) continue;
      await salary.click({ position });
      await expect(amount, `${size}, spot ${i}`).toBeFocused();
    }
    if (size !== 'half') {
      const highest = form.getByLabel('Posting’s highest pay');
      await highest.click();
      await expect(highest).toBeFocused();
    }
    // Outside the amount itself, a click selects it, so typing replaces it.
    await amount.blur();
    await salary.locator('.label-text').click();
    await form.keyboard.type('105000');
    await expect(amount).toHaveValue('105000');
    await form.keyboard.press('Tab');
    await expect(amount).toHaveValue('$105,000');

    if (size !== 'half') {
      await expect(form.getByLabel('Posting’s highest pay')).toHaveValue('$120,000');
      const mark = salary.locator('.pay-mark');
      await expect(mark).toHaveAttribute('style', /left: 60%/);
      await amount.fill('180000');
      await expect(mark).toHaveAttribute('style', /left: 84%/);
      await amount.fill('');
      await expect(mark).toHaveCount(0);
    }
    if (size === 'tall') {
      await expect(amount).toHaveCSS('font-size', '26px');
      await expect(salary.locator('.fact')).toHaveText(['medical', 'Full-time']);
    }
    await amount.fill('97000');
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form.getByRole('link', { name: 'Open in Notion' })).toBeVisible();
    expect(env.mock.created.at(-1)!.properties.Salary).toEqual({ number: 97000 });
    await form.close();
  }
});

test('Stage at Full row is a track to press or use by keyboard', async () => {
  await setDatabases([db({ sizes: { stage: 'full' } })]);
  const form = await openForm('/job?id=track');
  const track = form.getByRole('radiogroup', { name: 'Stage' });
  await expect(track.getByRole('radio')).toHaveText(['Not Applied', 'Applied', 'Offer']);
  await expect(track.getByRole('radio', { name: 'Applied', exact: true })).toBeChecked();
  await track.getByRole('radio', { name: 'Applied', exact: true }).focus();
  await form.keyboard.press('ArrowLeft');
  await expect(track.getByRole('radio', { name: 'Not Applied' })).toBeChecked();
  await expect(track.getByRole('radio', { name: 'Not Applied' })).toBeFocused();
  await track.getByRole('radio', { name: 'Offer' }).click();
  await expect(track.getByRole('radio', { name: 'Offer' })).toBeChecked();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('link', { name: 'Open in Notion' })).toBeVisible();
  expect(env.mock.created.at(-1)!.properties['Interview Stage ']).toEqual({
    status: { name: 'Offer ' },
  });
  await form.close();
});

test('Stage: Rejected turns the track gray, and Tall offers every stage', async () => {
  await setDatabases([db({ sizes: { stage: 'full' }, defaultStage: 'Rejected ' })]);
  let form = await openForm('/job?id=rejected');
  const stage = field(form, 'Stage');
  await expect(stage.locator('.track')).toHaveClass(/\bended\b/);
  await expect(stage).toContainText('Rejected');
  await expect(stage.getByRole('radio', { checked: true })).toHaveCount(0);
  await form.close();

  await setDatabases([db({ sizes: { stage: 'tall' } })]);
  form = await openForm('/job?id=stage-tall');
  const all = form.getByRole('radiogroup', { name: 'Stage' });
  await expect(all.getByRole('radio')).toHaveText(['Not Applied', 'Applied', 'Offer', 'Rejected']);
  await all.getByRole('radio', { name: 'Rejected' }).click();
  await expect(field(form, 'Stage').locator('.track')).toHaveClass(/\bended\b/);
  await form.close();
});

test('Follow-up says how soon; Tall adds a 14-day strip', async () => {
  await setDatabases([db()]);
  let form = await openForm('/job?id=soon');
  await expect(field(form, 'Follow-up').locator('.label-note')).toHaveText('In 7 days');
  await expect(field(form, 'Date applied').locator('.label-note')).toHaveText('Today');
  await form.close();

  await setDatabases([db({ sizes: { followUp: 'tall' } })]);
  form = await openForm('/job?id=strip');
  const followUp = field(form, 'Follow-up');
  await expect(followUp.locator('.big')).toHaveText('In 7 days');
  await expect(followUp.locator('.day-strip')).toBeVisible();
  await expect(form.getByLabel('Follow-up')).toHaveValue(dateIn(7));
  await form.getByLabel('Follow-up').fill(dateIn(40));
  await expect(followUp.locator('.big')).toHaveText('In 40 days');
  await expect(followUp.locator('.day-strip')).toHaveCount(0);
  await form.getByLabel('Follow-up').fill(dateIn(-3));
  await expect(followUp.locator('.big')).toHaveText('3 days ago');
  await expect(followUp.locator('.day-strip')).toHaveCount(0);
  await followUp.getByRole('button', { name: 'In 14 days' }).click();
  await expect(followUp.locator('.day-strip')).toBeVisible();
  await form.getByLabel('Follow-up').fill('');
  await expect(followUp.locator('.big')).toHaveCount(0);
  await form.close();
});

test('Tier has bars, work type has icons, and new roles and cities say so', async () => {
  const sizes = { tier: 'half', role: 'full', city: 'full', notes: 'full' };
  await setDatabases([db({ sizes, defaultTier: '1 Want' })]);
  let form = await openForm('/job?id=bars');
  await expect(field(form, 'Tier').locator('.tier-bars .on')).toHaveCount(3);
  await form.getByLabel('Tier').selectOption('3 Stretch');
  await expect(field(form, 'Tier').locator('.tier-bars .on')).toHaveCount(1);
  await expect(field(form, 'Work type').locator('.work-icon')).toHaveCount(3);

  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  await expect(field(form, 'Position/Role').locator('.new-mark')).toHaveCount(0);
  await roles.fill('Chief Tinkerer');
  await roles.press('Enter');
  await expect(field(form, 'Position/Role').locator('.new-mark')).toHaveText('new');
  await form.close();

  await setDatabases([db({ sizes: { tier: 'tall', workType: 'tall' } })]);
  form = await openForm('/job?id=bars-tall');
  await expect(field(form, 'Tier').locator('.tier-bars')).toHaveCount(3);
  await expect(field(form, 'Work type')).toContainText('Austin');
  await form.close();
});

test('Notes at Tall shows chips and leaves the text alone; Full row counts the lines', async () => {
  const text = 'Pay: $95k\nBenefits: medical\nSchedule: Full-time\nGood team';
  await setDatabases([db()]);
  let form = await openForm('/job?id=chips');
  const notes = form.getByLabel('Notes');
  await notes.fill(text);
  await expect(field(form, 'Notes').locator('.fact')).toHaveText(['$95k', 'medical', 'Full-time']);
  await notes.press('End');
  await notes.pressSequentially('!');
  await expect(notes).toHaveValue(`${text}!`);
  await form.close();

  await env.worker.evaluate(async () => {
    const { settings } = (await chrome.storage.local.get('settings')) as {
      settings: { databases: { sizes?: object }[] };
    };
    settings.databases[0]!.sizes = { notes: 'full' };
    await chrome.storage.local.set({ settings });
  });
  form = await openForm('/job?id=chips');
  await expect(field(form, 'Notes').locator('.label-note')).toHaveText('4 lines');
  await form.close();
});

test('size previews never cut a value off', async () => {
  await setDatabases([db({ defaultTier: '2 Reachable' })]);
  const form = await openForm('/job?id=previews');
  await form.getByLabel('Notes').fill('Pay: $95,000–$120,000/year\nBenefits: medical, 401(k)');
  const roles = form.getByRole('combobox', { name: 'Position/Role' });
  await roles.fill('Junior Data Analyst');
  await roles.press('Enter');
  await form.getByRole('radio', { name: 'Hybrid' }).click();
  await editLayout(form);
  const tiles = form.locator('.tile');
  for (let i = 0; i < (await tiles.count()); i++) {
    await tiles.nth(i).click();
    const cut = await form
      .locator('.size-options .preview-value')
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1)
          .map((el) => el.textContent),
      );
    expect(cut, (await tiles.nth(i).getAttribute('aria-label'))!).toEqual([]);
  }
  // Salary's previews: a short amount, then the pay bar.
  await tile(form, 'Salary, Half').click();
  const options = form.locator('.size-options > button');
  await expect(options.nth(0).locator('.preview-value')).toHaveText('$70k');
  await expect(options.nth(1).locator('.pay-bar')).toBeVisible();
  await expect(options.nth(2).locator('.pay-bar')).toBeVisible();
  for (const el of await form.locator('.size-options *').all())
    expect(await el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThan(
      10.9,
    );
  await form.close();
});

test('more than 5 stages: a track of Notion’s groups, with the stage in a dropdown', async () => {
  await setDatabases([db({ sizes: { stage: 'full' } }, 'ds-stages')], { activeDb: 'ds-stages' });
  const form = await openForm('/job?id=many-stages');
  const stage = field(form, 'Stage');
  await expect(stage.locator('.step')).toHaveText(['To-do', 'In progress', 'Complete']);
  await expect(stage.locator('.step.now')).toHaveText('In progress');
  // The dropdown names the stage; the track doesn't repeat it.
  await expect(form.getByLabel('Stage')).toHaveValue('Applied ');
  await expect(stage.locator('.track-current')).toHaveCount(0);
  await form.getByLabel('Stage').selectOption('Offer ');
  await expect(stage.locator('.step.now')).toHaveText('Complete');
  await form.close();
});

// Types for the service-worker callback above (it runs in the extension, not in Node).
declare const chrome: {
  storage: {
    local: {
      get: (key: string) => Promise<object>;
      set: (items: object) => Promise<void>;
    };
  };
};
