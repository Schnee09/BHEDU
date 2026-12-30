import { AttendanceStatus } from './types';
import { ATTENDANCE_WEIGHTS, calculateConductFromCounts } from './rate';

export interface AttendanceSummary {
  present: number;
  absent: number;
  late: number;
  excused: number;
  total: number;
  attendanceRate: number;
  attendanceRateNullable: number | null;
  conductScore: number | null;
  conductLabel: string;
}

export function calculateAttendanceRate(
  present: number,
  late: number,
  total: number,
  excused = 0
): number {
  if (total <= 0) return 0;
  const weighted =
    present * ATTENDANCE_WEIGHTS.present +
    late * ATTENDANCE_WEIGHTS.late +
    excused * ATTENDANCE_WEIGHTS.excused;
  return Math.round((weighted / total) * 100);
}

export function summarizeAttendanceStatuses(
  records: ReadonlyArray<{ status: string }>
): AttendanceSummary {
  const counts = records.reduce(
    (acc, record) => {
      switch (record.status) {
        case AttendanceStatus.PRESENT:
          acc.present += 1;
          break;
        case AttendanceStatus.ABSENT:
          acc.absent += 1;
          break;
        case AttendanceStatus.LATE:
          acc.late += 1;
          break;
        case AttendanceStatus.EXCUSED:
          acc.excused += 1;
          break;
      }
      return acc;
    },
    { present: 0, absent: 0, late: 0, excused: 0 }
  );

  const total = records.length;
  const conduct = calculateConductFromCounts(counts);
  const attendanceRate = calculateAttendanceRate(
    counts.present,
    counts.late,
    total,
    counts.excused
  );

  return {
    ...counts,
    total,
    attendanceRate,
    attendanceRateNullable: conduct.rate,
    conductScore: conduct.score,
    conductLabel: conduct.labelVi,
  };
}
