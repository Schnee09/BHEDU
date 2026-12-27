/// Attendance Repository - synced with Web API (/api/attendance & /api/attendance/bulk)
library;

import 'dart:developer' as developer;
import '../../config/supabase_config.dart';
import '../../core/services/web_api_client.dart';
import '../models/attendance_model.dart';

class AttendanceRepository {
  final WebApiClient _webApi;

  AttendanceRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get attendance records for a student
  Future<List<AttendanceModel>> getStudentAttendance({
    required String studentId,
  }) async {
    final response = await supabase
        .from('attendance')
        .select('*, profiles(full_name), classes(name)')
        .eq('student_id', studentId)
        .isFilter('deleted_at', null)
        .order('date', ascending: false)
        .limit(100);

    return (response as List)
        .map((json) => AttendanceModel.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  /// Get attendance records for a class on a specific date
  Future<List<AttendanceModel>> getClassAttendance({
    required String classId,
    required String date,
  }) async {
    try {
      final json = await _webApi.getJson(
        '/api/attendance',
        queryParameters: {'class_id': classId, 'date': date, 'limit': '200'},
      );
      final raw = json['data'] ?? json['records'];
      final list = raw is List ? raw : const [];
      if (list.isNotEmpty) {
        return list
            .whereType<Map<String, dynamic>>()
            .map((item) => AttendanceModel.fromJson(item))
            .toList();
      }
    } catch (e) {
      developer.log('[AttendanceRepository] getClassAttendance API fallback: $e');
    }

    final response = await supabase
        .from('attendance')
        .select('*, profiles(full_name)')
        .eq('class_id', classId)
        .eq('date', date)
        .isFilter('deleted_at', null)
        .order('created_at');

    return (response as List)
        .map((json) => AttendanceModel.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  /// Save attendance for a whole class atomically via Web API
  Future<void> markBulkAttendance({
    required String classId,
    required String date,
    required List<Map<String, dynamic>> records,
  }) async {
    await _webApi.postJson(
      '/api/attendance/bulk',
      body: {
        'class_id': classId,
        'date': date,
        'records': records,
      },
    );
  }

  /// Mark attendance for a single student (uses Web API bulk endpoint first, falls back to Supabase using real `remarks` column)
  Future<AttendanceModel> markAttendance({
    required String studentId,
    required String classId,
    required String date,
    required String status,
    String? notes,
    String? markedBy,
    bool isQrCheckIn = false,
  }) async {
    try {
      await markBulkAttendance(
        classId: classId,
        date: date,
        records: [
          {
            'student_id': studentId,
            'status': status,
            if (notes != null && notes.isNotEmpty) 'remarks': notes,
          },
        ],
      );
    } catch (e) {
      developer.log('[AttendanceRepository] markAttendance API fallback: $e');
    }

    final response = await supabase
        .from('attendance')
        .upsert(
          {
            'student_id': studentId,
            'class_id': classId,
            'date': date,
            'status': status,
            if (notes != null) 'remarks': notes,
            if (markedBy != null) 'marked_by': markedBy,
          },
          onConflict: 'student_id,class_id,date',
        )
        .select('*, profiles(full_name), classes(name)')
        .single();

    return AttendanceModel.fromJson(response);
  }

  /// Get attendance summary for a student
  Future<Map<String, int>> getAttendanceSummary({
    required String studentId,
  }) async {
    final response = await supabase
        .from('attendance')
        .select('status')
        .eq('student_id', studentId)
        .isFilter('deleted_at', null);

    final summary = <String, int>{
      'present': 0,
      'absent': 0,
      'late': 0,
      'excused': 0,
    };

    for (final record in response) {
      final status = record['status'] as String?;
      if (status != null && summary.containsKey(status)) {
        summary[status] = (summary[status] ?? 0) + 1;
      }
    }

    return summary;
  }
}
