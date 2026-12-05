import {
  getTimetableFilterEndpoints,
  getTimetableSlotsEndpoint,
  resolveInitialDisplayLayout,
} from '@/lib/timetable/useTimetableState';

describe('resolveInitialDisplayLayout', () => {
  it('preserves a valid saved preference', () => {
    expect(resolveInitialDisplayLayout('grid', 390)).toBe('grid');
  });

  it('defaults to agenda on narrow screens', () => {
    expect(resolveInitialDisplayLayout(null, 390)).toBe('agenda');
  });

  it('defaults to timeline on wide screens or invalid preferences', () => {
    expect(resolveInitialDisplayLayout('unsupported', 1280)).toBe('timeline');
  });
});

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

describe('getTimetableFilterEndpoints', () => {
  it('omits protected directory requests when their permissions are denied', () => {
    expect(getTimetableFilterEndpoints({ canViewClasses: false, canViewUsers: false })).toEqual({
      classes: null,
      teachers: null,
      tutors: null,
      resources: '/api/settings?category=resource',
    });
  });

  it('includes each directory only when its effective permission is granted', () => {
    expect(getTimetableFilterEndpoints({ canViewClasses: true, canViewUsers: false })).toEqual({
      classes: '/api/classes',
      teachers: null,
      tutors: null,
      resources: '/api/settings?category=resource',
    });
  });
});
