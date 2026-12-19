import { describe, expect, it } from 'vitest';
import { baseForRoles, baseFromTitle, optionForBucket } from '@/lib/base';

const OPTIONS = ['ADMIN', 'DATA', 'PRODUCT', 'SUPPORT', 'GENERAL'];

describe('baseFromTitle', () => {
  it.each([
    ['IT Support Specialist', 'SUPPORT'],
    ['Help Desk Technician I', 'SUPPORT'],
    ['Customer Success Associate', 'SUPPORT'],
    ['Product Support Specialist', 'SUPPORT'],
    ['Associate Product Manager', 'PRODUCT'],
    ['Technical Program Manager', 'PRODUCT'],
    ['Project Coordinator', 'PRODUCT'],
    ['Data Analyst', 'DATA'],
    ['Business Intelligence Developer', 'DATA'],
    ['Data Coordinator', 'DATA'],
    ['Administrative Assistant', 'ADMIN'],
    ['Office Coordinator', 'ADMIN'],
    ['Front Desk Receptionist', 'ADMIN'],
  ])('%s -> %s', (title, base) => {
    expect(baseFromTitle([title], OPTIONS)).toBe(base);
  });

  it('leaves titles no rule covers alone', () => {
    expect(baseFromTitle(['Software Engineer'], OPTIONS)).toBeUndefined();
    expect(baseFromTitle([], OPTIONS)).toBeUndefined();
  });

  it('returns nothing when the database has no such option', () => {
    expect(baseFromTitle(['Data Analyst'], ['ADMIN', 'GENERAL'])).toBeUndefined();
  });

  it('uses the first title that matches', () => {
    expect(baseFromTitle(['Software Engineer', 'Data Analyst'], OPTIONS)).toBe('DATA');
  });
});

describe('baseForRoles', () => {
  it('follows the roles while Base is still the one Tachion chose', () => {
    expect(baseForRoles(['Data Analyst'], 'GENERAL', 'GENERAL', 'GENERAL', OPTIONS)).toBe('DATA');
  });

  it('goes back to the prefilled Base when no rule matches', () => {
    expect(baseForRoles(['Software Engineer'], 'DATA', 'DATA', 'GENERAL', OPTIONS)).toBe('GENERAL');
  });

  it('never moves a Base the user picked', () => {
    expect(baseForRoles(['Data Analyst'], 'ADMIN', 'GENERAL', 'GENERAL', OPTIONS)).toBeUndefined();
  });

  it('returns nothing when Base would not change', () => {
    expect(baseForRoles(['Data Analyst'], 'DATA', 'DATA', 'GENERAL', OPTIONS)).toBeUndefined();
  });
});

describe('resume options named anything', () => {
  const OWN = ['General CV', 'Data CV', 'PM resume', 'IT / Help desk', 'Office'];

  it.each([
    ['Data Analyst', 'Data CV'],
    ['Associate Product Manager', 'PM resume'],
    ['Help Desk Technician', 'IT / Help desk'],
    ['Administrative Assistant', 'Office'],
  ])('%s -> %s', (title, option) => {
    expect(baseFromTitle([title], OWN)).toBe(option);
  });

  it('prefers an option named exactly after the bucket', () => {
    expect(optionForBucket('DATA', ['Data CV', 'data'])).toBe('data');
  });

  it('matches whole words only and leaves unrelated options alone', () => {
    expect(optionForBucket('SUPPORT', ['Digital', 'Kitchen'])).toBeUndefined();
    expect(baseFromTitle(['Data Analyst'], ['Engineering', 'Design'])).toBeUndefined();
  });
});
