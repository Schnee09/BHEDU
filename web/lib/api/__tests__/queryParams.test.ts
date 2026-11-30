import { parseBoundedInteger } from '../queryParams';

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
