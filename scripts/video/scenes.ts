import type { Stage } from './record.ts';

export interface Scene {
  name: string;
  settings: object;
  /** Before recording starts. */
  prepare?: (s: Stage) => Promise<void>;
  run: (s: Stage) => Promise<void>;
}

const tracker = {
  dataSourceId: 'ds-mock',
  title: 'Job tracker',
  map: {},
  fieldOrder: [],
  // The posting's address is only for the video.
  hidden: ['website'],
  sizes: { salary: 'full', stage: 'full', followUp: 'tall' },
  defaultStage: 'Applied ',
  defaultTier: '',
  defaultBase: 'DATA',
};
const settings = {
  notionToken: 'test-token',
  mode: 'popup',
  databases: [tracker],
  activeDb: 'ds-mock',
  layoutOffer: 'done',
};

export const SCENES: Scene[] = [
  {
    name: 'save',
    settings,
    async run(s) {
      await s.caption('Found a job you like?');
      await s.moveXY(...s.point(0.62, 0.62), 10);
      await s.wait(400);
      await s.click('tachion-root .bubble');
      const form = await s.form();
      await form.getByLabel('Company', { exact: true }).waitFor();
      await s.caption(
        'Tachion fills it in',
        'Company, role, city, pay and notes, read from the posting.',
      );
      await s.zoom(1.25, 'header', form, 600);
      await s.wait(500);
      await s.scroll('[data-field=notes], .field:has([aria-label=Notes])', form, 750);
      await s.wait(600);
      await s.zoom(1, undefined, undefined, 450);
      const before = s.mock.created.length;
      await s.click('button.primary', form);
      await form.getByRole('heading', { name: /today/ }).waitFor();
      if (s.mock.created.length !== before + 1) throw new Error('The job was not saved.');
      await s.caption('Press Save. It’s in Notion.');
      await s.zoom(1.35, '.success h2', form, 500);
      await s.wait(500);
      s.still();
      await s.wait(200);
      await s.zoom(1, undefined, undefined, 400);
      await s.click('button[aria-label="Close"]', form);
      await s.page.locator('tachion-root .bubble.logged').waitFor();
      // Moving away ends the hover left by the closed panel, which would show the circle's ×.
      await s.moveXY(...s.point(0.6, 0.5), 450);
      await s.wait(800);
    },
  },
  {
    name: 'layout',
    settings: {
      ...settings,
      databases: [
        {
          ...tracker,
          fieldOrder: ['role', 'salary', 'city', 'workType', 'source', 'stage'],
          sizes: { ...tracker.sizes, salary: 'half', city: 'half' },
        },
      ],
    },
    async prepare(s) {
      const form = await s.openForm();
      await s.scroll('.edit-layout, button:text-is("Edit layout")', form, 50);
      await s.moveXY(...s.point(0.4, 0.5), 10);
      await s.caption('Make the form yours', 'Move, resize or hide any field.');
      await s.wait(500);
    },
    async run(s) {
      const form = await s.form();
      await s.wait(500);
      await s.click('button:text-is("Edit layout")', form);
      await form.locator('.tile-grid').waitFor();
      await s.wait(500);
      const salary = await s.box('.tile[data-field=salary]', form);
      const role = await s.box('.tile[data-field=role]', form);
      const up = role.y + role.h * 0.2 - (salary.y + salary.h * 0.4);
      await s.drag('.tile[data-field=salary]', [0, up], form, [0.4, 0.4]);
      await s.wait(500);
      await s.caption('Pull a corner to resize', 'Bigger sizes show more, like the pay range.');
      await s.drag('.tile[data-field=salary] .tile-corner', [salary.w, 0], form);
      await s.wait(700);
      s.still();
      await s.click('button:text-is("Done")', form);
      await form.getByRole('button', { name: 'Edit layout' }).waitFor();
      const first = form.locator('.fields > .field').first();
      if ((await first.getAttribute('data-field')) !== 'salary')
        throw new Error('Salary was not moved to the top.');
      if (!(await first.getAttribute('class'))!.includes('full'))
        throw new Error('Salary was not resized.');
      await s.scroll('.link-line', form, 600);
      await s.wait(1300);
    },
  },
  {
    name: 'contact',
    settings: { ...settings, contactsDb: 'ds-contacts' },
    async prepare(s) {
      const form = await s.openForm();
      await form.getByLabel('Contact', { exact: true }).fill('Ana Ruiz, recruiter');
      await s.click('button.primary', form);
      await form.getByRole('button', { name: 'Add Ana Ruiz to contacts' }).waitFor();
      await s.moveXY(...s.point(0.45, 0.6), 10);
      await s.caption('Know someone there?', 'Tachion picked up the name you typed.');
      await s.wait(900);
    },
    async run(s) {
      const form = await s.form();
      await s.wait(500);
      await s.click('button:text-is("Add Ana Ruiz to contacts")', form);
      await form.getByLabel('LinkedIn').waitFor();
      await s.wait(500);
      await s.caption('Type just the ending', 'The LinkedIn link writes itself.');
      await s.click('input[aria-label=LinkedIn]', form, [0.4, 0.5]);
      await s.zoom(1.25, 'input[aria-label=LinkedIn]', form, 500);
      await s.type('anaruiz', 80);
      await s.wait(200);
      await s.page.keyboard.press('Tab');
      await s.wait(900);
      s.still();
      await s.zoom(1, undefined, undefined, 450);
      const before = s.mock.created.length;
      await s.click('button.primary', form);
      await form.getByRole('heading', { name: 'Contact saved' }).waitFor();
      const sent = JSON.stringify(s.mock.created.at(-1)!.properties);
      if (s.mock.created.length !== before + 1 || !sent.includes('linkedin.com/in/anaruiz'))
        throw new Error('The contact was not saved with its LinkedIn link.');
      await s.caption('Saved, and linked to the job');
      await s.wait(1300);
    },
  },
  {
    name: 'places',
    settings: { ...settings, states: ['WA'] },
    async prepare(s) {
      const form = await s.openForm();
      await s.click('button[aria-label="Remove Austin"]', form);
      await s.moveXY(...s.point(0.45, 0.6), 10);
      await s.caption('Any US city, as you type', 'Even before it’s in your tracker.');
      await s.wait(500);
    },
    async run(s) {
      const form = await s.form();
      await s.wait(300);
      await s.click('input[aria-label=City]', form, [0.3, 0.5]);
      await s.type('spok', 110);
      await form.getByRole('listbox', { name: 'City' }).getByText('Spokane').first().waitFor();
      await s.wait(600);
      s.still();
      await s.click('.combo-row', form, [0.2, 0.5]);
      await s.wait(700);
      const options = await s.openOptions();
      const tacoma = '.place:has-text("Tacoma") input';
      await options.locator(tacoma).waitFor();
      await options.evaluate(() => {
        const h = [...document.querySelectorAll('h2')].find((h) => h.textContent === 'Places')!;
        h.scrollIntoView({ block: 'start' });
        scrollBy(0, -16);
      });
      await s.caption('Looking somewhere new?', 'Check off cities and add them all at once.');
      await s.wait(500);
      await s.click(tacoma, options);
      await s.click('.place:has-text("Bellevue") input', options);
      await s.wait(200);
      await s.click('.places button.primary', options);
      await options.getByText('Added 2 places to Notion.').waitFor();
      await s.wait(1200);
    },
  },
  {
    name: 'main',
    settings,
    async run(s) {
      await s.caption('Applying to a lot of jobs?', 'Keep track of every one without the typing.');
      await s.moveXY(...s.point(0.62, 0.62), 10);
      await s.wait(2300);
      await s.caption('Open a posting, click the circle');
      await s.wait(700);
      const form = await s.openForm();
      await s.wait(500);
      await s.caption(
        'Tachion fills it in',
        'Company, role, city, pay and notes, read from the posting.',
      );
      await s.zoom(1.25, 'header', form);
      await s.wait(1700);
      await s.scroll('[data-field=salary]', form, 1100);
      await s.wait(1300);
      await s.caption('Change anything you like', 'It’s all editable, and nothing is saved yet.');
      await s.scroll('input[aria-label=Contact]', form, 900);
      await s.click('input[aria-label=Contact]', form, [0.3, 0.5]);
      await s.type('Ana Ruiz, recruiter', 70);
      await s.wait(700);
      await s.zoom(1);
      const before = s.mock.created.length;
      await s.caption('Press Save');
      await s.click('button.primary', form);
      await form.getByRole('heading', { name: /today/ }).waitFor();
      if (s.mock.created.length !== before + 1) throw new Error('The job was not saved.');
      await s.zoom(1.35, '.success h2', form, 600);
      await s.wait(700);
      s.still();
      await s.wait(900);
      await s.caption('It’s in your Notion tracker', 'With your own columns and options.');
      await s.showTracker();
      await s.wait(3000);
      await s.end();
      await s.wait(2600);
    },
  },
];
