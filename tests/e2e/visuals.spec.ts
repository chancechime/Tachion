import { expect, test } from '@playwright/test';
import { db, editLayout, field, setupExtension, tile } from './harness';

/** What each tile draws. */
const { setDatabases, openForm } = setupExtension();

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
