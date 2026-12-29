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

  const DashboardStats({
    required this.totalStudents,
    required this.totalTeachers,
    required this.totalClasses,
    required this.attendanceRate,
    required this.averageGrade,
    required this.todayLessons,
  });

  static const empty = DashboardStats(
    totalStudents: 0,
    totalTeachers: 0,
    totalClasses: 0,
    attendanceRate: 0,
    averageGrade: 0,
    todayLessons: 0,
  );

  factory DashboardStats.fromApiJson(Map<String, dynamic> json) {
    return DashboardStats(
      totalStudents:
          ((json['totalStudents'] ??
                      json['studentsCount'] ??
                      json['total_students'] ??
                      0)
                  as num)
              .toInt(),
      totalTeachers: ((json['totalTeachers'] ?? 0) as num).toInt(),
      totalClasses:
          ((json['totalClasses'] ??
                      json['classesCount'] ??
                      json['total_classes'] ??
                      0)
                  as num)
              .toInt(),
      attendanceRate:
          ((json['attendanceRate'] ?? json['attendance_rate'] ?? 0) as num)
              .toDouble(),
      averageGrade:
          ((json['averageGPA'] ??
                      json['averageGrade'] ??
                      json['gpa'] ??
                      0)
                  as num)
              .toDouble(),
      todayLessons:
          ((json['attendanceToday'] ??
                      json['todayClasses'] ??
                      json['todaySessions'] ??
                      json['todayLessons'] ??
                      0)
                  as num)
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

  Future<DashboardStats> getStats({UserRole? role}) async {
    return handleAsyncErrors(() async {
      final endpoint = _endpointForRole(role);
      if (endpoint == null) return DashboardStats.empty;
      try {
        final json = await _webApi.getJson(endpoint);
        final data = (json['data'] as Map<String, dynamic>?) ?? json;
        return DashboardStats.fromApiJson(data);
      } catch (e) {
        developer.log('[DashboardRepository] $endpoint unavailable: $e');
        return DashboardStats.empty;
      }
    });
  }
}
