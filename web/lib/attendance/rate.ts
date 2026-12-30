export const ATTENDANCE_WEIGHTS = {
  present: 1.0,
  late: 0.75,
  excused: 0.5,
  absent: 0.0,
} as const;

export type ConductStanding = 'excellent' | 'good' | 'fair' | 'attention';
export type ConductColor = 'emerald' | 'blue' | 'amber' | 'rose' | 'stone';

export interface ConductCounts {
  present: number;
  late: number;
  excused: number;
  absent: number;
}

export interface ConductAssessment {
  rate: number | null;
  score: number | null;
  standing: ConductStanding | null;
  labelVi: string;
  color: ConductColor;
}

export function calculateConductFromCounts({
  present,
  late,
  excused,
  absent,
}: ConductCounts): ConductAssessment {
  const safePresent = Math.max(0, Number(present) || 0);
  const safeLate = Math.max(0, Number(late) || 0);
  const safeExcused = Math.max(0, Number(excused) || 0);
  const safeAbsent = Math.max(0, Number(absent) || 0);
  const total = safePresent + safeLate + safeExcused + safeAbsent;

  if (total === 0) {
    return {
      rate: null,
      score: null,
      standing: null,
      labelVi: 'Chưa có dữ liệu',
      color: 'stone',
    };
  }

  const weighted =
    safePresent * ATTENDANCE_WEIGHTS.present +
    safeLate * ATTENDANCE_WEIGHTS.late +
    safeExcused * ATTENDANCE_WEIGHTS.excused;

  const ratio = weighted / total;
  const rate = Math.round(ratio * 1000) / 10;
  const score = Math.round(ratio * 100) / 10;

  if (score >= 9.0) {
    return { rate, score, standing: 'excellent', labelVi: 'Xuất sắc', color: 'emerald' };
  }
  if (score >= 8.0) {
    return { rate, score, standing: 'good', labelVi: 'Tốt', color: 'blue' };
  }
  if (score >= 6.5) {
    return { rate, score, standing: 'fair', labelVi: 'Khá', color: 'amber' };
  }
  return { rate, score, standing: 'attention', labelVi: 'Cần chú ý', color: 'rose' };
}

export function calculateConductFromStatuses(statuses: string[]): ConductAssessment {
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;

  for (const status of statuses) {
    const s = (status || '').toLowerCase();
    if (s === 'present') present += 1;
    else if (s === 'late') late += 1;
    else if (s === 'excused') excused += 1;
    else if (s === 'absent') absent += 1;
  }

  return calculateConductFromCounts({ present, late, excused, absent });
}

export function calculateAttendanceRate(statuses: string[], decimalPlaces = 0): number | null {
  if (statuses.length === 0) return null;

  let weighted = 0;
  for (const status of statuses) {
    const s = (status || '').toLowerCase();
    if (s === 'present') weighted += ATTENDANCE_WEIGHTS.present;
    else if (s === 'late') weighted += ATTENDANCE_WEIGHTS.late;
    else if (s === 'excused') weighted += ATTENDANCE_WEIGHTS.excused;
  }

  const precision = 10 ** decimalPlaces;
  return Math.round((weighted / statuses.length) * 100 * precision) / precision;
}
