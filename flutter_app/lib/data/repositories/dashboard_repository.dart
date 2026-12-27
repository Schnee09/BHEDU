/// Dashboard Repository - synced with Web API /api/dashboard/stats
library;

import 'dart:developer' as developer;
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

  factory DashboardStats.fromApiJson(Map<String, dynamic> json) {
    return DashboardStats(
      totalStudents: ((json['totalStudents'] ?? 0) as num).toInt(),
      totalTeachers: ((json['totalTeachers'] ?? 0) as num).toInt(),
      totalClasses: ((json['totalClasses'] ?? 0) as num).toInt(),
      attendanceRate: ((json['attendanceRate'] ?? 0) as num).toDouble(),
      averageGrade: ((json['averageGPA'] ?? json['averageGrade'] ?? 0) as num).toDouble(),
      todayLessons: ((json['attendanceToday'] ?? json['todayLessons'] ?? 0) as num).toInt(),
    );
  }
}

class DashboardRepository extends BaseRepository {
  final WebApiClient _webApi;

  DashboardRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  Future<DashboardStats> getStats() async {
    return handleAsyncErrors(() async {
      // 1. Fetch center-wide metrics strictly from Web API
      try {
        final json = await _webApi.getJson('/api/dashboard/stats');
        final data = (json['data'] as Map<String, dynamic>?) ?? json;
        return DashboardStats.fromApiJson(data);
      } catch (e) {
        developer.log('[DashboardRepository] /api/dashboard/stats unavailable: $e');
        return const DashboardStats(
          totalStudents: 0,
          totalTeachers: 0,
          totalClasses: 0,
          attendanceRate: 0,
          averageGrade: 0,
          todayLessons: 0,
        );
      }
    });
  }
}
