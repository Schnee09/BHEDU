import {
  calculateAttendanceRate,
  calculateConductFromCounts,
  calculateConductFromStatuses,
} from '../rate';

describe('calculateAttendanceRate (weighted)', () => {
  it('returns null when attendance has not been recorded', () => {
    expect(calculateAttendanceRate([])).toBeNull();
  });

  it('applies weighted values: present=1.0, late=0.75, excused=0.5, absent=0.0', () => {
    // (1.0 + 0.75 + 0 + 0.5) / 4 * 100 = 56.25 -> 56
    expect(calculateAttendanceRate(['present', 'late', 'absent', 'excused'])).toBe(56);
    expect(calculateAttendanceRate(['present', 'late', 'absent', 'excused'], 1)).toBe(56.3);
  });

  it('supports a requested decimal precision', () => {
    // (1.0 + 0.75 + 0) / 3 * 100 = 58.333... -> 58.3
    expect(calculateAttendanceRate(['present', 'late', 'absent'], 1)).toBe(58.3);
  });
});

describe('calculateConductFromCounts & calculateConductFromStatuses', () => {
  it('returns empty assessment when total is zero', () => {
    expect(calculateConductFromCounts({ present: 0, late: 0, excused: 0, absent: 0 })).toEqual({
      rate: null,
      score: null,
      standing: null,
      labelVi: 'Chưa có dữ liệu',
      color: 'stone',
    });
  });

  it('classifies standings accurately on the 10-point scale', () => {
    expect(calculateConductFromStatuses(['present', 'present', 'present', 'late'])).toMatchObject({
      rate: 93.8,
      score: 9.4,
      standing: 'excellent',
      labelVi: 'Xuất sắc',
    });
    expect(
      calculateConductFromStatuses(['present', 'present', 'present', 'excused'])
    ).toMatchObject({
      rate: 87.5,
      score: 8.8,
      standing: 'good',
      labelVi: 'Tốt',
    });
    expect(calculateConductFromStatuses(['present', 'present', 'excused', 'absent'])).toMatchObject(
      {
        rate: 62.5,
        score: 6.3,
        standing: 'attention',
        labelVi: 'Cần chú ý',
      }
    );
  });
});
