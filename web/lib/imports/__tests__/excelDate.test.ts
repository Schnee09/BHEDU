import { normalizeExcelDate } from '../excelDate';

describe('normalizeExcelDate', () => {
  it('preserves the calendar fields of Date values', () => {
    expect(normalizeExcelDate(new Date(2026, 9, 25, 0, 30), '2026-01-01')).toBe('2026-10-25');
  });

  it('converts Excel serial dates', () => {
    expect(normalizeExcelDate(46_220, '2026-01-01')).toBe('2026-07-17');
  });

  it('accepts valid date-only strings and trims whitespace', () => {
    expect(normalizeExcelDate(' 2026-10-25 ', '2026-01-01')).toBe('2026-10-25');
  });

  it('uses the supplied fallback for unsupported or invalid values', () => {
    expect(normalizeExcelDate('25/10/2026', '2026-01-01')).toBe('2026-01-01');
    expect(normalizeExcelDate(new Date('invalid'), '2026-01-01')).toBe('2026-01-01');
  });
});
