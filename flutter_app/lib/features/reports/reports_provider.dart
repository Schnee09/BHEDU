/// Reports Provider - real analytics from BH-EDU Web API (no hardcoded trends)
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../../data/models/class_model.dart';
import '../../data/repositories/classes_repository.dart';
import '../../shared/providers/auth_provider.dart';
import '../attendance/attendance_screen.dart';
import '../grades/grades_screen.dart';

class WeeklyAttendancePoint {
  final String dayLabel;
  final double value;

  const WeeklyAttendancePoint({required this.dayLabel, required this.value});
}

/// Attendance summary provider for a student
final studentAttendanceSummaryProvider = FutureProvider.family<Map<String, int>, String>((ref, studentId) async {
  final repo = ref.watch(attendanceRepositoryProvider);
  if (studentId.isEmpty) {
    return {'present': 0, 'absent': 0, 'late': 0, 'excused': 0};
  }
  return repo.getAttendanceSummary(studentId: studentId);
});

/// Real weekday attendance trend for a student (Mon-Sat) computed from attendance records
final studentWeeklyTrendProvider = FutureProvider.family<List<WeeklyAttendancePoint>, String>((ref, studentId) async {
  if (studentId.isEmpty) return const [];
  final repo = ref.watch(attendanceRepositoryProvider);
  final records = await repo.getStudentAttendance(studentId: studentId);

  const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  final totals = List<int>.filled(6, 0);
  final presents = List<int>.filled(6, 0);

  for (final r in records) {
    try {
      final dt = DateTime.parse(r.date);
      if (dt.weekday >= 1 && dt.weekday <= 6) {
        final idx = dt.weekday - 1;
        totals[idx]++;
        if (r.status == AttendanceStatus.present || r.status == AttendanceStatus.late) {
          presents[idx]++;
        }
      }
    } catch (_) {}
  }

  return List.generate(
    6,
    (i) => WeeklyAttendancePoint(
      dayLabel: dayNames[i],
      value: totals[i] > 0 ? (presents[i] / totals[i] * 100) : 0,
    ),
  );
});

/// Real recent grade trend for a student
final studentGradeDistributionProvider = FutureProvider.family<List<double>, String>((ref, studentId) async {
  if (studentId.isEmpty) return const [];
  final repo = ref.watch(gradesRepositoryProvider);
  final grades = await repo.getStudentGrades(studentId: studentId);
  if (grades.isEmpty) return const [];
  return grades.take(10).map((g) => g.score).toList().reversed.toList();
});

/// Center/Teacher weekly attendance rates via GET /api/dashboard/weekly-attendance
final staffWeeklyAttendanceProvider = FutureProvider<List<WeeklyAttendancePoint>>((ref) async {
  final json = await ref.watch(webApiClientProvider).getJson('/api/dashboard/weekly-attendance');
  final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
  final raw = data['weeklyData'] ?? json['weeklyData'];
  if (raw is! List) return const [];
  return raw
      .whereType<Map<String, dynamic>>()
      .map(
        (item) => WeeklyAttendancePoint(
          dayLabel: (item['name'] as String?) ?? '',
          value: (item['present'] as num?)?.toDouble() ?? 0,
        ),
      )
      .toList();
});

/// Center/Teacher attendance aggregates via GET /api/reports/attendance
final staffAttendanceSummaryProvider = FutureProvider<Map<String, int>>((ref) async {
  final repo = ref.watch(attendanceRepositoryProvider);
  final profile = ref.watch(authNotifierProvider).value;
  final role = profile?.role;
  final isCenterWide = role == UserRole.superAdmin ||
      role == UserRole.owner ||
      role == UserRole.admin;

  String? classId;
  if (!isCenterWide) {
    final selected = ref.watch(selectedReportClassIdProvider);
    final classes = await ref.watch(reportClassesProvider.future);
    classId = selected ?? (classes.isNotEmpty ? classes.first.id : null);
    if (classId == null) {
      return {'present': 0, 'absent': 0, 'late': 0, 'excused': 0};
    }
  }

  final json = await repo.getAttendanceReport(classId: classId);
  final agg = json['aggregates'] is Map
      ? json['aggregates'] as Map
      : (json['data'] is Map && (json['data'] as Map)['aggregates'] is Map
          ? (json['data'] as Map)['aggregates'] as Map
          : null);
  if (agg == null) {
    return {'present': 0, 'absent': 0, 'late': 0, 'excused': 0};
  }
  return {
    'present': (agg['present'] as num?)?.toInt() ?? 0,
    'absent': (agg['absent'] as num?)?.toInt() ?? 0,
    'late': (agg['late'] as num?)?.toInt() ?? 0,
    'excused': (agg['excused'] as num?)?.toInt() ?? 0,
  };
});

final reportClassesProvider = FutureProvider<List<ClassModel>>((ref) async {
  return ClassesRepository().getClasses();
});

final selectedReportClassIdProvider = StateProvider<String?>((ref) => null);

final staffClassGradeReportProvider = FutureProvider.family<Map<String, dynamic>, String>((ref, classId) async {
  return ref.watch(gradesRepositoryProvider).getClassGradeReport(classId);
});
