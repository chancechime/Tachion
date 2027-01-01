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

test('options: select every state, every city of one, Canada and another country', async () => {
  await setDatabases([db()]);
  const page = await env.context.newPage();
  await page.goto(`chrome-extension://${env.extensionId}/options.html`);
  const stored = async () => (await storedSettings()).states as string[];
  await page.getByRole('button', { name: 'Select all states' }).click();
  await expect.poll(async () => (await stored()).length).toBe(51);
  // With that many, each state's cities start folded.
  await expect(page.getByRole('group', { name: /^Places in/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Uncheck all states' }).click();
  await expect.poll(stored).toEqual([]);

  await page.getByText('Canada', { exact: true }).click();
  await page.getByRole('button', { name: 'Select all provinces' }).click();
  await expect.poll(async () => (await stored()).length).toBe(14);
  await page.getByRole('button', { name: 'Uncheck all provinces' }).click();
  await page.getByRole('group', { name: 'Canada' }).getByLabel('Yukon').check();
  await expect(
    page.getByRole('group', { name: 'Places in Yukon' }).getByLabel('Whitehorse'),
  ).toBeVisible();

  await page.getByText('Other countries', { exact: true }).click();
  await page.getByLabel('Find a country').fill('irel');
  await page.getByRole('group', { name: 'Other countries' }).getByLabel('Ireland').check();
  const ireland = page.getByRole('group', { name: 'Places in Ireland' });
  await ireland.getByRole('button', { name: /^Select all \d+ cities$/ }).click();
  await expect(ireland.getByLabel('Galway')).toBeChecked();
  await expect(ireland.getByLabel('Ireland (whole country)')).not.toBeChecked();
  // One you don't want comes back out.
  await ireland.getByLabel('Galway').uncheck();
  await page.getByRole('button', { name: /^Add \d+ places to Notion$/ }).click();
  await expect(page.getByText(/^Added \d+ places to Notion\.$/)).toBeVisible();
  await expect(ireland.getByLabel(/^Dublin/)).toBeDisabled();
  await expect(ireland.getByLabel('Galway')).toBeEnabled();

  // More than Notion can hold: says so instead of sending it.
  const states = page.getByRole('group', { name: 'States' });
  await page.getByText('US states', { exact: true }).click();
  for (const name of ['California', 'Texas', 'Florida', 'Illinois']) {
    if (!(await states.isVisible())) await page.getByText('US states', { exact: true }).click();
    await states.getByLabel(name, { exact: true }).check();
    await page
      .getByRole('group', { name: `Places in ${name}` })
      .getByRole('button', { name: /^Select all \d+ cities$/ })
      .click();
  }
  await expect(page.getByRole('alert')).toContainText('Notion allows 1,000 options');
  await expect(page.getByRole('button', { name: /^Add .* to Notion$/ })).toBeDisabled();

  // Uncheck one section, then every place, then everything.
  const texas = page.getByRole('group', { name: 'Places in Texas' });
  await texas.getByRole('button', { name: 'Uncheck all in Texas' }).click();
  await expect(texas.getByLabel('Houston', { exact: true })).not.toBeChecked();
  await expect(
    page.getByRole('group', { name: 'Places in Florida' }).getByLabel('Miami', { exact: true }),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Uncheck all places' }).click();
  await expect(page.getByRole('button', { name: 'Add to Notion', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Uncheck all countries' }).click();
  await expect.poll(stored).not.toContain('@IE');
  await expect.poll(stored).toContain('TX');
  await page.getByRole('button', { name: 'Uncheck everything' }).click();
  await expect.poll(stored).toEqual([]);
  // Places already added stay in Notion.
  await page.getByRole('group', { name: 'Other countries' }).getByLabel('Ireland').check();
  await expect(ireland.getByLabel(/^Dublin/)).toBeDisabled();
  await page.close();

  // The chosen country's cities are suggested in the form.
  const form = await openForm('/job?id=abroad');
  await form.getByRole('combobox', { name: 'City' }).fill('galw');
  await expect(
    form.getByRole('listbox', { name: 'City' }).getByRole('option').first(),
  ).toContainText('Galway');
  await form.close();
});
