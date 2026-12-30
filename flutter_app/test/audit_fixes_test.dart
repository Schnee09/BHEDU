import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/data/repositories/dashboard_repository.dart';

void main() {
  group('DashboardStats.fromApiJson role mappings', () {
    test('parses Teacher dashboard keys accurately', () {
      final stats = DashboardStats.fromApiJson({
        'myClassCount': 4,
        'myStudentCount': 62,
        'myClassesAvgGPA': 8.2,
        'todaySlotsCount': 3,
      });
      expect(stats.totalClasses, 4);
      expect(stats.totalStudents, 62);
      expect(stats.averageGrade, 8.2);
      expect(stats.todayLessons, 3);
    });

    test('parses Tutor dashboard keys accurately', () {
      final stats = DashboardStats.fromApiJson({
        'myStudentCount': 5,
        'todaySessionsCount': 2,
        'totalSessionsCount': 14,
      });
      expect(stats.totalStudents, 5);
      expect(stats.todayLessons, 2);
      expect(stats.totalSessions, 14);
    });

    test('parses Student dashboard keys accurately', () {
      final stats = DashboardStats.fromApiJson({
        'gpa': 8.7,
        'attendanceRate': 92.5,
        'totalClasses': 3,
        'upcomingAssignments': [
          {'id': 'a1'},
          {'id': 'a2'},
        ],
      });
      expect(stats.averageGrade, 8.7);
      expect(stats.attendanceRate, 92.5);
      expect(stats.totalClasses, 3);
      expect(stats.upcomingCount, 2);
    });
  });
}
