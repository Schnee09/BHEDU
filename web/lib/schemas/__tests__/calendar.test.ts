import { calendarEventSchema, calendarQuerySchema } from '@/lib/schemas/requests/calendar';

const validEvent = {
  title: 'Kiểm tra giữa kỳ',
  event_type: 'exam',
  start_date: '2026-12-04',
  is_all_day: true,
};

describe('calendarEventSchema', () => {
  it('accepts a valid center event', () => {
    expect(calendarEventSchema.parse(validEvent)).toMatchObject(validEvent);
  });

  it.each([
    [{ ...validEvent, start_date: '2026-02-30' }, 'invalid date'],
    [{ ...validEvent, end_date: '2026-12-03' }, 'end date before start'],
    [{ ...validEvent, start_time: '25:00' }, 'invalid time'],
    [{ ...validEvent, color: 'red' }, 'invalid color'],
    [{ ...validEvent, title: 'a'.repeat(201) }, 'oversized title'],
  ])('rejects invalid event: %s (%s)', (event, _description) => {
    void _description;
    expect(calendarEventSchema.safeParse(event).success).toBe(false);
  });

  it('requires the end time to follow the start time for a timed one-day event', () => {
    expect(
      calendarEventSchema.safeParse({
        ...validEvent,
        is_all_day: false,
        start_time: '10:00',
        end_time: '09:30',
      }).success
    ).toBe(false);
  });
});

describe('calendarQuerySchema', () => {
  it('coerces valid year and month values', () => {
    expect(calendarQuerySchema.parse({ year: '2026', month: '12' })).toMatchObject({
      year: 2026,
      month: 12,
    });
  });

  it.each([{ month: '0' }, { month: '13' }, { month: 'abc' }, { year: '2500' }])(
    'rejects invalid calendar filters: %s',
    (query) => {
      expect(calendarQuerySchema.safeParse(query).success).toBe(false);
    }
  );
});
