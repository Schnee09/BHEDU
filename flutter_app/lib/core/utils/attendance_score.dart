/// Unified weighted attendance & conduct score calculator (matches Web formula).
library;

class AttendanceWeights {
  static const double present = 1.0;
  static const double late = 0.75;
  static const double excused = 0.5;
  static const double absent = 0.0;
}

class AttendanceConductAssessment {
  final int total;
  final double? rate;
  final double? score;
  final String? standing;
  final String labelVi;

  const AttendanceConductAssessment({
    required this.total,
    required this.rate,
    required this.score,
    required this.standing,
    required this.labelVi,
  });

  bool get isEmpty => total == 0 || score == null || rate == null;
}

double _round1(double v) => (v * 10).roundToDouble() / 10;

AttendanceConductAssessment calculateConductFromCounts({
  required int present,
  required int late,
  required int excused,
  required int absent,
}) {
  final p = present < 0 ? 0 : present;
  final l = late < 0 ? 0 : late;
  final e = excused < 0 ? 0 : excused;
  final a = absent < 0 ? 0 : absent;
  final total = p + l + e + a;

  if (total == 0) {
    return const AttendanceConductAssessment(
      total: 0,
      rate: null,
      score: null,
      standing: null,
      labelVi: 'Chưa có dữ liệu',
    );
  }

  final weighted = p * AttendanceWeights.present +
      l * AttendanceWeights.late +
      e * AttendanceWeights.excused;
  final ratio = weighted / total;
  final rate = _round1(ratio * 100);
  final score = _round1(ratio * 10);

  if (score >= 9.0) {
    return AttendanceConductAssessment(
      total: total,
      rate: rate,
      score: score,
      standing: 'excellent',
      labelVi: 'Xuất sắc',
    );
  }
  if (score >= 8.0) {
    return AttendanceConductAssessment(
      total: total,
      rate: rate,
      score: score,
      standing: 'good',
      labelVi: 'Tốt',
    );
  }
  if (score >= 6.5) {
    return AttendanceConductAssessment(
      total: total,
      rate: rate,
      score: score,
      standing: 'fair',
      labelVi: 'Khá',
    );
  }
  return AttendanceConductAssessment(
    total: total,
    rate: rate,
    score: score,
    standing: 'attention',
    labelVi: 'Cần chú ý',
  );
}
