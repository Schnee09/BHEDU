import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/core/utils/attendance_score.dart';

void main() {
  group('calculateConductFromCounts', () {
    test('returns empty assessment when no sessions are recorded', () {
      final result = calculateConductFromCounts(
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
      );
      expect(result.isEmpty, isTrue);
      expect(result.score, isNull);
      expect(result.rate, isNull);
      expect(result.labelVi, 'Chưa có dữ liệu');
    });

    test('applies weighted values (present=1.0, late=0.75, excused=0.5, absent=0.0)', () {
      // (2 + 0.75 + 0.5) / 5 = 0.65 -> 65.0%, 6.5/10 (Khá)
      final result = calculateConductFromCounts(
        present: 2,
        late: 1,
        excused: 1,
        absent: 1,
      );
      expect(result.isEmpty, isFalse);
      expect(result.rate, 65.0);
      expect(result.score, 6.5);
      expect(result.standing, 'fair');
      expect(result.labelVi, 'Khá');
    });

    test('assigns correct standings for excellent, good, and attention', () {
      expect(
        calculateConductFromCounts(present: 3, late: 1, excused: 0, absent: 0).labelVi,
        'Xuất sắc',
      );
      expect(
        calculateConductFromCounts(present: 3, late: 0, excused: 1, absent: 0).labelVi,
        'Tốt',
      );
      expect(
        calculateConductFromCounts(present: 1, late: 0, excused: 0, absent: 2).labelVi,
        'Cần chú ý',
      );
    });
  });
}
