import { formatDateISO, getStartOfWeek, getWeekDates } from '../date';

describe('date utilities', () => {
  it('formats a calendar date without converting it through UTC', () => {
    const date = new Date(2026, 9, 25, 0, 30);

    expect(formatDateISO(date)).toBe('2026-10-25');
  });

  it('returns Monday as the start of a calendar week', () => {
    expect(formatDateISO(getStartOfWeek(new Date(2026, 9, 25)))).toBe('2026-10-19');
  });

  it('generates all seven calendar dates without changing their day', () => {
    expect(getWeekDates(new Date(2026, 9, 21)).map(formatDateISO)).toEqual([
      '2026-10-19',
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
    ]);
  });
});
