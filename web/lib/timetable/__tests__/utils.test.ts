import { getTimetableDayIndex } from '../utils';

describe('getTimetableDayIndex', () => {
  it.each([
    ['2026-12-07', 0],
    ['2026-12-12', 5],
    ['2026-12-13', 6],
  ])('maps %s to timetable day index %i', (date, expected) => {
    expect(getTimetableDayIndex(date)).toBe(expected);
  });

  it('rejects invalid date-only values', () => {
    expect(() => getTimetableDayIndex('2026-02-30')).toThrow('YYYY-MM-DD');
  });
});
