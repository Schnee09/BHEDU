import { buildCsvContent } from '@/lib/export/exportUtils';

describe('buildCsvContent', () => {
  it('quotes headers and values consistently', () => {
    expect(
      buildCsvContent([
        { name: 'Nguyen, An', score: 9 },
        { name: 'Tran B', score: null },
      ])
    ).toBe('"name","score"\n"Nguyen, An","9"\n"Tran B",""');
  });

  it('neutralizes formulas in browser-generated exports', () => {
    expect(buildCsvContent([{ email: '=cmd', reason: '  @SUM(A1:A2)' }])).toBe(
      '"email","reason"\n"\'=cmd","\'  @SUM(A1:A2)"'
    );
  });

  it('returns an empty string for empty data', () => {
    expect(buildCsvContent([])).toBe('');
  });
});
