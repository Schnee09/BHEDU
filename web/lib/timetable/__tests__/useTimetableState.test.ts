import { getTimetableSlotsEndpoint } from '@/lib/timetable/useTimetableState';

describe('getTimetableSlotsEndpoint', () => {
  const currentWeekStart = '2026-11-23';

  it('uses the center-wide endpoint only with timetable.view_all', () => {
    expect(
      getTimetableSlotsEndpoint({ selectedClass: '', currentWeekStart, canViewAll: true })
    ).toBe('/api/timetable/all?week_start_date=2026-11-23');
  });

  it('uses the personal endpoint when center-wide access is denied', () => {
    expect(
      getTimetableSlotsEndpoint({ selectedClass: '', currentWeekStart, canViewAll: false })
    ).toBe('/api/timetable/my?week_start_date=2026-11-23');
  });

  it('keeps an explicitly selected class scoped through the standard endpoint', () => {
    expect(
      getTimetableSlotsEndpoint({
        selectedClass: 'class-1',
        currentWeekStart,
        canViewAll: false,
      })
    ).toBe('/api/timetable?class_id=class-1&week_start_date=2026-11-23');
  });
});
