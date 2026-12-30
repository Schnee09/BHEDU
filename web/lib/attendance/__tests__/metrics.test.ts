import { calculateAttendanceRate, summarizeAttendanceStatuses } from '../metrics';

describe('summarizeAttendanceStatuses (weighted)', () => {
  it('counts every supported status and computes weighted conduct score & rate', () => {
    // (2*1 + 1*0.75 + 1*0.5) / 5 = 3.25 / 5 = 0.65 => 65%, score 6.5 (Khá)
    expect(
      summarizeAttendanceStatuses([
        { status: 'present' },
        { status: 'present' },
        { status: 'late' },
        { status: 'absent' },
        { status: 'excused' },
      ])
    ).toEqual({
      present: 2,
      absent: 1,
      late: 1,
      excused: 1,
      total: 5,
      attendanceRate: 65,
      attendanceRateNullable: 65,
      conductScore: 6.5,
      conductLabel: 'Khá',
    });
  });

  it('returns zero legacy rate and null conduct score for an empty data set', () => {
    expect(summarizeAttendanceStatuses([])).toEqual({
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      total: 0,
      attendanceRate: 0,
      attendanceRateNullable: null,
      conductScore: null,
      conductLabel: 'Chưa có dữ liệu',
    });
  });
});

describe('calculateAttendanceRate (weighted)', () => {
  it('weights late at 0.75 and excused at 0.5', () => {
    // (2 + 0.75) / 4 * 100 = 68.75 -> 69
    expect(calculateAttendanceRate(2, 1, 4)).toBe(69);
    // (2 + 0.75 + 0.5) / 4 * 100 = 81.25 -> 81
    expect(calculateAttendanceRate(2, 1, 4, 1)).toBe(81);
  });

  it('returns zero when no attendance has been marked', () => {
    expect(calculateAttendanceRate(0, 0, 0)).toBe(0);
  });
});
