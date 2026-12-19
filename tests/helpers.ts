import type { FieldMap } from '@/lib/fields';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Parses a fixture HTML file into a fresh Document. */
export function loadFixture(name: string): Document {
  const html = readFileSync(join(__dirname, 'fixtures', name), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Field map of the author's tracker (exact column names, trailing spaces included). */
export const AUTHOR_MAP: FieldMap = {
  company: 'Company ',
  role: 'Position/Role',
  link: 'Link',
  website: 'Website',
  dateApplied: 'Date Applied ',
  stage: 'Interview Stage ',
  source: 'Source',
  workType: 'Location ',
  city: 'Location ',
  salary: 'Salary',
  base: 'Base',
  tier: 'Tier',
  followUp: 'Follow-up',
  contact: 'Contact',
  notes: 'Notes/ Comments/ Benefits',
};
