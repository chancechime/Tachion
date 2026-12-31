import { expect, test } from '@playwright/test';
import { E2E_BASE } from './constants';
import { db, setupExtension } from './harness';

/** Places: suggestions in City, and adding places to Notion from options. */
const { env, setDatabases, storedSettings, openForm } = setupExtension();

test('City suggests US places that are not in Notion yet, and saves the one picked', async () => {
  await setDatabases([db()], { states: ['WA'] });
  const form = await openForm('/job?id=places');
  const city = form.getByRole('combobox', { name: 'City' });
  await city.fill('spo');
  const rows = form.getByRole('listbox', { name: 'City' }).getByRole('option');
  const first = rows.first();
  await expect(first).toContainText('Spokane');
  await expect(first).toContainText('new');
  // Your own options come before suggestions and aren't repeated.
  await city.fill('sea');
  await expect(rows.first()).toHaveText('Seattle');
  await expect(rows.filter({ hasText: /^Seattle/ })).toHaveCount(1);
  // A place that isn't in the list can still be added as typed.
  await city.fill('Zzyzx');
  await expect(rows).toHaveText(['Add “Zzyzx”']);
  await city.fill('spokane');
  await city.press('Enter');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(form.getByRole('heading', { name: /today/ })).toBeVisible();
  expect(JSON.stringify(env.mock.created.at(-1)!.properties['Location '])).toContain('"Spokane"');
});

test('options: add places to the tracker without losing its options', async () => {
  await setDatabases([db()]);
  const page = await env.context.newPage();
  await page.goto(`chrome-extension://${env.extensionId}/options.html`);
  const states = page.getByRole('group', { name: 'States' });
  await states.getByLabel('Washington', { exact: true }).check();
  const places = page.getByRole('group', { name: 'Places in Washington' });
  await expect(places.getByLabel('Seattle')).toBeDisabled(); // already in Notion
  await expect(places.getByLabel('Tacoma')).not.toBeChecked();
  await places.getByLabel('Tacoma').check();
  await places.getByRole('button', { name: /Show all/ }).click();
  await places.getByLabel('Redmond').check();
  await page.getByRole('button', { name: 'Add 2 places to Notion' }).click();
  await expect(page.getByText('Added 2 places to Notion.')).toBeVisible();

  const res = await fetch(`${E2E_BASE}/v1/data_sources/ds-mock`, {
    headers: { Authorization: 'Bearer test-token' },
  });
  const { properties } = await res.json();
  expect(properties['Location '].multi_select.options.map((o: { name: string }) => o.name)).toEqual(
    ['Hybrid ', 'Remote ', 'On-site ', 'Austin', 'Seattle', 'Tacoma', 'Redmond'],
  );

  // Unchecking the state changes only Tachion.
  await states.getByLabel('Washington', { exact: true }).uncheck();
  await expect(places).toHaveCount(0);
  await expect.poll(async () => (await storedSettings()).states).toEqual([]);
});
