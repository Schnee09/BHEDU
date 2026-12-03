import { encodeCsvCell, encodeCsvRow } from '@/lib/export/csv';

describe('CSV encoding', () => {
  it.each(['=1+1', '+cmd', '-2+3', '@SUM(A1:A2)', '  =HYPERLINK("https://evil.test")'])(
    'neutralizes spreadsheet formulas: %s',
    (value) => {
      expect(encodeCsvCell(value)).toBe(`"'${value.replace(/"/g, '""')}"`);
    }
  );

  it('escapes quotes and preserves numeric values', () => {
    expect(encodeCsvRow(['Nguyen "An", A', -2, null])).toBe('"Nguyen ""An"", A","-2",""');
  });
});
