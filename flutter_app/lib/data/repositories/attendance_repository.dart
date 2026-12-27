/// Attendance Repository - synced with Web API (/api/attendance, /api/attendance/bulk, /api/reports/attendance)
library;

import 'dart:developer' as developer;
import '../../config/supabase_config.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../models/attendance_model.dart';

class AttendanceRepository {
  final WebApiClient _webApi;

  AttendanceRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  Map<String, int> _parseSummary(dynamic rawSummary, List<AttendanceModel> fallbackRecords) {
    if (rawSummary is Map) {
      return {
        'present': (rawSummary['present'] as num?)?.toInt() ?? 0,
        'absent': (rawSummary['absent'] as num?)?.toInt() ?? 0,
        'late': (rawSummary['late'] as num?)?.toInt() ?? 0,
        'excused': (rawSummary['excused'] as num?)?.toInt() ?? 0,
      };
    }

    final summary = <String, int>{
      'present': 0,
      'absent': 0,
      'late': 0,
      'excused': 0,
    };
    for (final r in fallbackRecords) {
      final key = r.status.value;
      summary[key] = (summary[key] ?? 0) + 1;
    }
    return summary;
  }

  /// Fetch attendance records & server-computed summary via Web API
  Future<({List<AttendanceModel> records, Map<String, int> summary})> getAttendanceRecords({
    String? classId,
    String? date,
    String? dateFrom,
    String? dateTo,
    String? studentId,
    int limit = 100,
  }) async {
    final params = <String, String>{
      'limit': '$limit',
      if (classId != null && classId.isNotEmpty) 'class_id': classId,
      if (date != null && date.isNotEmpty) 'date': date,
      if (dateFrom != null && dateFrom.isNotEmpty) 'date_from': dateFrom,
      if (dateTo != null && dateTo.isNotEmpty) 'date_to': dateTo,
      if (studentId != null && studentId.isNotEmpty) 'student_id': studentId,
    };

    try {
      final json = await _webApi.getJson('/api/attendance', queryParameters: params);
      final raw = json['data'] ?? json['records'];
      final list = raw is List ? raw : const [];
      final records = list
          .whereType<Map<String, dynamic>>()
          .map((item) => AttendanceModel.fromJson(item))
          .toList();
      final summary = _parseSummary(json['summary'], records);
      return (records: records, summary: summary);
    } catch (e) {
      developer.log('[AttendanceRepository] getAttendanceRecords API fallback: $e');
    }

    var query = supabase
        .from('attendance')
        .select('*, profiles(full_name), classes(name)')
        .isFilter('deleted_at', null);

    if (studentId != null && studentId.isNotEmpty) {
      query = query.eq('student_id', studentId);
    }
    if (classId != null && classId.isNotEmpty) {
      query = query.eq('class_id', classId);
    }
    if (date != null && date.isNotEmpty) {
      query = query.eq('date', date);
    }
    if (dateFrom != null && dateFrom.isNotEmpty) {
      query = query.gte('date', dateFrom);
    }
    if (dateTo != null && dateTo.isNotEmpty) {
      query = query.lte('date', dateTo);
    }

    final response = await query.order('date', ascending: false).limit(limit);
    final records = (response as List)
        .map((json) => AttendanceModel.fromJson(json as Map<String, dynamic>))
        .toList();
    return (records: records, summary: _parseSummary(null, records));
  }

  /// Get attendance records for a student
  Future<List<AttendanceModel>> getStudentAttendance({
    required String studentId,
    String? classId,
    String? dateFrom,
    String? dateTo,
  }) async {
    final result = await getAttendanceRecords(
      studentId: studentId,
      classId: classId,
      dateFrom: dateFrom,
      dateTo: dateTo,
      limit: 100,
    );
    return result.records;
  }

  /// Get attendance records for a class on a specific date
  Future<List<AttendanceModel>> getClassAttendance({
    required String classId,
    required String date,
  }) async {
    final result = await getAttendanceRecords(
      classId: classId,
      date: date,
      limit: 200,
    );
    return result.records;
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

  /// Mark attendance for a single student via Web API bulk endpoint (falls back to Supabase)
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
      return AttendanceModel(
        id: '',
        studentId: studentId,
        classId: classId,
        date: date,
        status: AttendanceStatus.fromString(status),
        notes: notes,
        markedBy: markedBy,
        isQrCheckIn: isQrCheckIn,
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
    final result = await getAttendanceRecords(studentId: studentId, limit: 200);
    return result.summary;
  }

  /// Fetch aggregate attendance report from Web API (/api/reports/attendance)
  Future<Map<String, dynamic>> getAttendanceReport({
    String? classId,
    String? dateFrom,
    String? dateTo,
  }) async {
    final params = <String, String>{
      if (classId != null && classId.isNotEmpty) 'class_id': classId,
      if (dateFrom != null && dateFrom.isNotEmpty) 'date_from': dateFrom,
      if (dateTo != null && dateTo.isNotEmpty) 'date_to': dateTo,
    };
    return _webApi.getJson('/api/reports/attendance', queryParameters: params);
  }
}
