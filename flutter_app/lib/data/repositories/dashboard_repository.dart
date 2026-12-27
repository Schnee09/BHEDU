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
      // 1. Prefer Web API for exact center-wide metrics
      try {
        final json = await _webApi.getJson('/api/dashboard/stats');
        final data = (json['data'] as Map<String, dynamic>?) ?? json;
        return DashboardStats.fromApiJson(data);
      } catch (e) {
        developer.log('[DashboardRepository] Web API fallback: $e');
      }

      // 2. Fallback to RLS-scoped direct counts (no fabricated numbers)
      int studentsCount = 0;
      try {
        final res = await supabase
            .from('profiles')
            .select('id')
            .eq('role', 'student')
            .limit(1)
            .count(CountOption.exact);
        studentsCount = res.count;
      } catch (e) {
        developer.log('Error getting students count', error: e);
      }

      int teachersCount = 0;
      try {
        final res = await supabase
            .from('profiles')
            .select('id')
            .eq('role', 'teacher')
            .limit(1)
            .count(CountOption.exact);
        teachersCount = res.count;
      } catch (e) {
        developer.log('Error getting teachers count', error: e);
      }

      int classesCount = 0;
      try {
        final res = await supabase.from('classes').select('id');
        classesCount = (res as List).length;
      } catch (e) {
        developer.log('Error getting classes count', error: e);
      }

      int todayLessons = 0;
      try {
        final todayWeekday = DateTime.now().weekday;
        final res = await supabase
            .from('timetable_slots')
            .select('id')
            .eq('day_of_week', todayWeekday)
            .limit(1)
            .count(CountOption.exact);
        todayLessons = res.count;
      } catch (e) {
        developer.log('Error getting lessons count', error: e);
      }

      return DashboardStats(
        totalStudents: studentsCount,
        totalTeachers: teachersCount,
        totalClasses: classesCount,
        attendanceRate: 0,
        averageGrade: 0,
        todayLessons: todayLessons,
      );
    });
  }
}
