import { describe, expect, it } from 'vitest';
import { filterOptions } from '@/entrypoints/form/Combobox';

const options = ['Software Engineer I', 'Junior Data Analyst', 'Data Engineer', 'Product Manager'];

describe('filterOptions', () => {
  it('ranks prefix matches before substring matches', () => {
    expect(filterOptions(options, 'data', [])).toEqual(['Data Engineer', 'Junior Data Analyst']);
  });
  it('ignores case, hyphens and extra spaces', () => {
    expect(filterOptions(options, '  PRODUCT-manager ', [])).toEqual(['Product Manager']);
  });
  it('excludes already-selected values', () => {
    expect(filterOptions(options, 'engineer', ['Data Engineer'])).toEqual(['Software Engineer I']);
  });
  it('returns everything (minus selected) for an empty query', () => {
    expect(filterOptions(options, '', ['Product Manager'])).toHaveLength(3);
  });
});
