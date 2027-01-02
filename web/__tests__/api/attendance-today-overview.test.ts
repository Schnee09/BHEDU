/**
 * @jest-environment node
 */
import { isoDateToTimetableDayOfWeek } from '@/app/api/attendance/today-overview/route';

describe('isoDateToTimetableDayOfWeek', () => {
  it('maps Monday..Sunday to BH-EDU convention 0..6', () => {
    expect(isoDateToTimetableDayOfWeek('2026-12-28')).toBe(0); // Monday
    expect(isoDateToTimetableDayOfWeek('2026-12-29')).toBe(1); // Tuesday
    expect(isoDateToTimetableDayOfWeek('2026-12-30')).toBe(2); // Wednesday
    expect(isoDateToTimetableDayOfWeek('2026-12-31')).toBe(3); // Thursday
    expect(isoDateToTimetableDayOfWeek('2027-01-01')).toBe(4); // Friday
    expect(isoDateToTimetableDayOfWeek('2027-01-02')).toBe(5); // Saturday
    expect(isoDateToTimetableDayOfWeek('2027-01-03')).toBe(6); // Sunday
  });
});
