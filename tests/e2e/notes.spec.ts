import { expect, test, type Page } from '@playwright/test';
import { db, setupExtension } from './harness';

/** The posting's pay edited in Salary and in Notes, and suggestions while typing Notes. */
const { env, setDatabases, openForm } = setupExtension();

const low = (form: Page) => form.getByLabel('Posting’s lowest pay');
const high = (form: Page) => form.getByLabel('Posting’s highest pay');
const notes = (form: Page) => form.getByLabel('Notes', { exact: true });
const offer = (form: Page) => form.locator('.note-suggestion');

test('the posting’s pay edited in Salary changes Notes, and the other way round', async () => {
  for (const size of ['full', 'tall']) {
    await setDatabases([db({ sizes: { salary: size, notes: 'tall' } })]);
    const form = await openForm(`/job?id=sync-${size}`);
    await notes(form).fill('Pay: $95k–$120k/year, plus bonus\nGood team');
    await expect(low(form)).toHaveValue('$95,000');

    // Typed key by key: nothing half typed reaches Notes.
    await high(form).click();
    await expect(high(form)).toBeFocused();
    await high(form).press('ControlOrMeta+a');
    await form.keyboard.type('130');
    await expect(notes(form)).toHaveValue('Pay: $95k–$120k/year, plus bonus\nGood team');
    await form.keyboard.type('000');
    await expect(notes(form)).toHaveValue('Pay: $95,000–$130,000/year, plus bonus\nGood team');
    await expect(high(form)).toHaveValue('130000');
    await form.keyboard.press('Tab');
    await expect(high(form)).toHaveValue('$130,000');

    // Past the other end: they swap once you leave the box.
    await low(form).fill('140000');
    await expect(low(form)).toHaveValue('140000');
    await low(form).blur();
    await expect(low(form)).toHaveValue('$130,000');
    await expect(high(form)).toHaveValue('$140,000');

    // Without a highest amount it's one amount; adding one makes a range again.
    await high(form).fill('');
    await expect(notes(form)).toHaveValue('Pay: $130,000/year, plus bonus\nGood team');
    await high(form).fill('150k');
    await expect(notes(form)).toHaveValue('Pay: $130,000–$150,000/year, plus bonus\nGood team');

    await notes(form).fill('Pay: $80k–$90k');
    await expect(low(form)).toHaveValue('$80,000');
    await expect(high(form)).toHaveValue('$90,000');

    // The amount you save is separate.
    await expect(form.getByLabel('Salary')).toHaveValue('$70,000');
    await low(form).fill('85000');
    await low(form).press('ControlOrMeta+Enter');
    await expect(form.getByRole('link', { name: 'Open in Notion' })).toBeVisible();
    const saved = env.mock.created.at(-1)!.properties;
    expect(saved.Salary).toEqual({ number: 70000 });
    expect(JSON.stringify(saved['Notes/ Comments/ Benefits'])).toContain('Pay: $85,000–$90,000');
    await form.close();
  }
});

test('Notes: Tab or a click adds the suggestion; without one Tab moves on', async () => {
  await setDatabases([db({ sizes: { notes: 'tall' }, fieldOrder: ['notes', 'source'] })]);
  const form = await openForm('/job-bullets?id=1');
  await expect(notes(form)).toHaveValue('Pay: $70,000/year');

  // Passing through with Tab offers nothing.
  await notes(form).fill('');
  await notes(form).blur();
  await notes(form).focus();
  await expect(offer(form)).toHaveCount(0);

  // A click into empty notes offers the posting's first fact.
  await notes(form).click();
  await expect(offer(form)).toContainText('Pay: $70,000/year');
  await offer(form).click();
  await expect(notes(form)).toHaveValue('Pay: $70,000/year');
  await expect(notes(form)).toBeFocused();
  await expect(offer(form)).toHaveCount(0);

  // The posting's bullets, not its menu.
  await form.keyboard.press('Enter');
  await form.keyboard.type('Must-haves: 3+ y');
  await expect(offer(form)).toContainText('years of experience with SQL and Python');
  await form.keyboard.press('Tab');
  await expect(notes(form)).toHaveValue(
    'Pay: $70,000/year\nMust-haves: 3+ years of experience with SQL and Python',
  );
  await expect(notes(form)).toBeFocused();
  await form.keyboard.press('ControlOrMeta+z');
  await expect(notes(form)).toHaveValue('Pay: $70,000/year\nMust-haves: 3+ y');
  await expect(offer(form)).toHaveCount(1);

  // Esc hides it and keeps the form; Tab then moves to the next field.
  await form.keyboard.press('Escape');
  await expect(offer(form)).toHaveCount(0);
  await form.keyboard.press('Tab');
  await expect(form.getByLabel('Source')).toBeFocused();

  // Shift+Tab always goes back, suggestion or not.
  await notes(form).click();
  await form.keyboard.press('ControlOrMeta+End');
  await form.keyboard.press('Enter');
  await form.keyboard.type('Comfort');
  await expect(offer(form)).toHaveCount(1);
  await form.keyboard.press('Shift+Tab');
  await expect(notes(form)).not.toBeFocused();
  await expect(notes(form)).toHaveValue(/Comfort$/);
  await form.close();
});

test('Notes on one line: a suggestion changes only the first line', async () => {
  await setDatabases([db({ sizes: { notes: 'full' } })]);
  const form = await openForm('/job-bullets?id=2');
  await notes(form).click();
  await notes(form).press('ControlOrMeta+a');
  await form.keyboard.type('Comfort');
  await expect(offer(form)).toContainText('Comfortable presenting to executives');
  await form.keyboard.press('Tab');
  await expect(notes(form)).toHaveValue('Comfortable presenting to executives');
  await form.close();
});
