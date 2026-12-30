/// Dashboard Repository - role-aware stats from Web APIs
library;

import 'dart:developer' as developer;
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import 'base_repository.dart';

class DashboardStats {
  final int totalStudents;
  final int totalTeachers;
  final int totalClasses;
  final double attendanceRate;
  final double averageGrade;
  final int todayLessons;
  final int totalSessions;
  final int upcomingCount;

  const DashboardStats({
    required this.totalStudents,
    required this.totalTeachers,
    required this.totalClasses,
    required this.attendanceRate,
    required this.averageGrade,
    required this.todayLessons,
    this.totalSessions = 0,
    this.upcomingCount = 0,
  });

  static const empty = DashboardStats(
    totalStudents: 0,
    totalTeachers: 0,
    totalClasses: 0,
    attendanceRate: 0,
    averageGrade: 0,
    todayLessons: 0,
    totalSessions: 0,
    upcomingCount: 0,
  );

  factory DashboardStats.fromApiJson(Map<String, dynamic> json) {
    return DashboardStats(
      totalStudents:
          ((json['myStudentCount'] ??
                      json['totalStudents'] ??
                      json['studentsCount'] ??
                      json['total_students'] ??
                      0)
                  as num)
              .toInt(),
      totalTeachers: ((json['totalTeachers'] ?? 0) as num).toInt(),
      totalClasses:
          ((json['myClassCount'] ??
                      json['totalClasses'] ??
                      json['classesCount'] ??
                      json['total_classes'] ??
                      0)
                  as num)
              .toInt(),
      attendanceRate:
          ((json['attendanceRate'] ?? json['attendance_rate'] ?? 0) as num)
              .toDouble(),
      averageGrade:
          ((json['myClassesAvgGPA'] ??
                      json['averageGPA'] ??
                      json['averageGrade'] ??
                      json['gpa'] ??
                      0)
                  as num)
              .toDouble(),
      todayLessons:
          ((json['todaySlotsCount'] ??
                      json['todaySessionsCount'] ??
                      json['todayAttendanceMarked'] ??
                      json['attendanceToday'] ??
                      json['todayClasses'] ??
                      json['todaySessions'] ??
                      json['todayLessons'] ??
                      0)
                  as num)
              .toInt(),
      totalSessions: ((json['totalSessionsCount'] ?? 0) as num).toInt(),
      upcomingCount: ((json['upcomingAssignments'] is List
              ? (json['upcomingAssignments'] as List).length
              : json['upcomingAssignments'] ?? 0) as num)
          .toInt(),
    );
  }
}

class DashboardRepository extends BaseRepository {
  final WebApiClient _webApi;

  DashboardRepository({WebApiClient? webApi})
    : _webApi = webApi ?? const WebApiClient();

  String? _endpointForRole(UserRole? role) {
    if (role == null || role.isManagement) {
      return '/api/dashboard/stats';
    }
    switch (role) {
      case UserRole.teacher:
        return '/api/teacher/dashboard';
      case UserRole.tutor:
        return '/api/tutor/dashboard';
      case UserRole.student:
        return '/api/student/dashboard';
      case UserRole.parent:
        return null; // Parent dashboard renders dedicated children cards
      default:
        return '/api/dashboard/stats';
    }
  }

  Future<DashboardStats> _loadStaffFallbackStats() async {
    final results = await Future.wait([
      _webApi.getJson('/api/students', queryParameters: {'limit': '1'}),
      _webApi.getJson('/api/classes', queryParameters: {'limit': '1'}),
      _webApi.getJson('/api/attendance/today-overview'),
    ]);

    final studentsTotal =
        ((results[0]['pagination'] as Map?)?['total'] as num?)?.toInt() ?? 0;
    final classesTotal =
        ((results[1]['pagination'] as Map?)?['total'] as num?)?.toInt() ?? 0;
    final overview = (results[2]['data'] as Map<String, dynamic>?) ?? const {};
    final scheduled = (overview['scheduled_today_count'] as num?)?.toInt() ?? 0;
    final marked = (overview['marked_today_count'] as num?)?.toInt() ?? 0;
    final rate = scheduled > 0 ? (marked / scheduled) * 100 : 0.0;

    return DashboardStats(
      totalStudents: studentsTotal,
      totalTeachers: 0,
      totalClasses: classesTotal,
      attendanceRate: rate,
      averageGrade: 0,
      todayLessons: scheduled,
    );
  }

  Future<DashboardStats> getStats({UserRole? role}) async {
    return handleAsyncErrors(() async {
      final endpoint = _endpointForRole(role);
      if (endpoint == null) return DashboardStats.empty;
      try {
        final json = await _webApi.getJson(endpoint);
        final data = (json['data'] as Map<String, dynamic>?) ?? json;
        return DashboardStats.fromApiJson(data);
      } on WebApiException catch (e) {
        if (role == UserRole.staff && e.statusCode == 403) {
          try {
            return await _loadStaffFallbackStats();
          } catch (fallbackErr) {
            developer.log('[DashboardRepository] staff fallback failed: $fallbackErr');
          }
        }
        developer.log('[DashboardRepository] $endpoint unavailable: $e');
        return DashboardStats.empty;
      } catch (e) {
        developer.log('[DashboardRepository] $endpoint unavailable: $e');
        return DashboardStats.empty;
      }
    });
  }
}
