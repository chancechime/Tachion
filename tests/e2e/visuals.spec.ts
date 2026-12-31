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
  await expect(tile(form, 'Base, Half').locator('.dot')).toHaveCount(1);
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
  await notes.fill('Pay: $95k–$120k');
  await expect(salary.getByRole('img', { name: '$95,000 to $120,000 a year' })).toBeVisible();
  await expect(salary).toContainText('$95k to $120k');
  await expect(salary).toContainText('$150k');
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

test('Salary at Tall: large range and chips; the typed amount still saves', async () => {
  await setDatabases([db({ sizes: { salary: 'tall' } })]);
  const form = await openForm('/job?id=pay-tall');
  await form.getByLabel('Notes').fill('Pay: $95k–$120k\nBenefits: medical\nSchedule: Full-time');
  const salary = field(form, 'Salary');
  await expect(salary.locator('.big')).toHaveText('$95k to $120k');
  await expect(salary.locator('.big')).toHaveCSS('font-size', '26px');
  await expect(salary.locator('.fact')).toHaveText(['medical', 'Full-time']);
  await expect(salary).toContainText('Saved amount');
  await form.getByLabel('Salary').fill('97000');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('link', { name: 'Open in Notion' })).toBeVisible();
  expect(env.mock.created.at(-1)!.properties.Salary).toEqual({ number: 97000 });
  await form.close();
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
