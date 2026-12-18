import { parseBoundedInteger, sanitizePostgrestSearch } from '../queryParams';

describe('parseBoundedInteger', () => {
  const options = { defaultValue: 3, max: 10 };

  it.each([
    [null, 3],
    ['', 3],
    ['invalid', 3],
    ['2.5', 3],
    ['-4', 1],
    ['0', 1],
    ['7', 7],
    ['999', 10],
  ])('normalizes %p to %p', (value, expected) => {
    expect(parseBoundedInteger(value, options)).toBe(expected);
  });
});

describe('sanitizePostgrestSearch', () => {
  it('strips PostgREST filter operators and wildcards while preserving Vietnamese text', () => {
    expect(sanitizePostgrestSearch('Nguyễn (An),%_.*\\')).toBe('Nguyễn An');
    expect(sanitizePostgrestSearch('***,,,...')).toBe('');
    expect(sanitizePostgrestSearch(null)).toBe('');
  });
});
