/// Classes Repository - strictly synced with BH-EDU Web API (no broken PostgREST fallbacks)
library;

import '../../core/services/web_api_client.dart';
import '../models/class_model.dart';
import '../models/profile_model.dart';

class ClassDetailBundle {
  final ClassModel classModel;
  final List<ProfileModel> students;
  final List<Map<String, dynamic>> timetable;

  const ClassDetailBundle({
    required this.classModel,
    required this.students,
    required this.timetable,
  });
}

class ClassesRepository {
  final WebApiClient _webApi;

  ClassesRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  List<ClassModel> _parseClassList(Map<String, dynamic> json) {
    final raw = json['data'] is List
        ? json['data'] as List
        : (json['data'] is Map<String, dynamic>
            ? (json['data']['data'] as List? ?? const [])
            : const []);
    return raw
        .whereType<Map<String, dynamic>>()
        .map((item) => ClassModel.fromJson(item))
        .toList();
  }

  /// Get all accessible classes via Web API (respects Zod limit <= 100 and auto-fetches page 2+ if needed)
  Future<List<ClassModel>> getClasses() async {
    final firstJson = await _webApi.getJson(
      '/api/classes',
      queryParameters: {'page': '1', 'limit': '100'},
    );
    final classes = _parseClassList(firstJson);

    final pagination = firstJson['pagination'];
    final total = pagination is Map ? (pagination['total'] as num?)?.toInt() ?? classes.length : classes.length;
    if (total > 100 && classes.isNotEmpty) {
      final totalPages = ((total + 99) ~/ 100).clamp(1, 5);
      for (int page = 2; page <= totalPages; page++) {
        final nextJson = await _webApi.getJson(
          '/api/classes',
          queryParameters: {'page': '$page', 'limit': '100'},
        );
        classes.addAll(_parseClassList(nextJson));
      }
    }

    return classes;
  }

  /// Get classes scoped for the current user (delegates to Web API role scoping)
  Future<List<ClassModel>> getTeacherClasses(String teacherId) async {
    return getClasses();
  }

  /// Get a single class with details via Web API
  Future<ClassModel?> getClass(String classId) async {
    final json = await _webApi.getJson('/api/classes/$classId');
    final raw = json['class'] ?? json['data'];
    if (raw is Map<String, dynamic>) {
      return ClassModel.fromJson(raw);
    }
    return null;
  }

  /// Get class detail together with enrolled students and timetable slots
  Future<ClassDetailBundle?> getClassDetailWithTimetable(String classId) async {
    final json = await _webApi.getJson(
      '/api/classes/$classId',
      queryParameters: {
        'include_students': 'true',
        'include_timetable': 'true',
      },
    );
    final rawClass = json['class'] ?? json['data'];
    if (rawClass is! Map<String, dynamic>) return null;

    final classModel = ClassModel.fromJson(rawClass);
    final rawStudents = rawClass['students'] is List ? rawClass['students'] as List : const [];
    final students = <ProfileModel>[];
    for (final item in rawStudents) {
      if (item is Map<String, dynamic>) {
        final normalized = Map<String, dynamic>.from(item);
        normalized['id'] = (item['student_id'] ?? item['id'] ?? '').toString();
        if ((normalized['id'] as String).isNotEmpty) {
          students.add(ProfileModel.fromJson(normalized));
        }
      }
    }

    final rawTimetable = rawClass['timetable'] is List ? rawClass['timetable'] as List : const [];
    final timetable = rawTimetable.whereType<Map<String, dynamic>>().toList();

    return ClassDetailBundle(
      classModel: classModel,
      students: students,
      timetable: timetable,
    );
  }

  /// Get class enrollment count via Web API
  Future<int> getEnrollmentCount(String classId) async {
    final json = await _webApi.getJson('/api/classes/$classId/students');
    final raw = json['students'] ?? json['data'];
    return raw is List ? raw.length : 0;
  }

  /// Create a new class via Web API
  Future<ClassModel> createClass({
    required String name,
    String? subjectId,
    String? room,
    String? schedule,
    String? teacherId,
    int? capacity,
  }) async {
    final json = await _webApi.postJson(
      '/api/classes',
      body: {
        'name': name.trim(),
        if (subjectId != null && subjectId.isNotEmpty) 'subject_id': subjectId,
        if (room != null && room.trim().isNotEmpty) 'room': room.trim(),
        if (schedule != null && schedule.trim().isNotEmpty) 'schedule': schedule.trim(),
        if (teacherId != null && teacherId.isNotEmpty) 'teacher_id': teacherId,
        if (capacity != null) 'capacity': capacity,
      },
    );
    final raw = json['class'] ?? (json['data'] is Map ? json['data']['class'] ?? json['data'] : null);
    if (raw is Map<String, dynamic>) {
      return ClassModel.fromJson(raw);
    }
    return ClassModel(id: '', name: name.trim());
  }

  /// Update an existing class via Web API
  Future<ClassModel> updateClass(
    String classId, {
    String? name,
    String? subjectId,
    String? room,
    String? schedule,
    String? teacherId,
    int? capacity,
    String? status,
  }) async {
    final json = await _webApi.patchJson(
      '/api/classes/$classId',
      body: {
        if (name != null) 'name': name.trim(),
        if (subjectId != null) 'subject_id': subjectId.isEmpty ? null : subjectId,
        if (room != null) 'room': room.trim().isEmpty ? null : room.trim(),
        if (schedule != null) 'schedule': schedule.trim().isEmpty ? null : schedule.trim(),
        if (teacherId != null) 'teacher_id': teacherId.isEmpty ? null : teacherId,
        if (capacity != null) 'capacity': capacity,
        if (status != null) 'status': status,
      },
    );
    final raw = json['class'] ?? json['data'];
    if (raw is Map<String, dynamic>) {
      return ClassModel.fromJson(raw);
    }
    return ClassModel(id: classId, name: name?.trim() ?? '');
  }
}
