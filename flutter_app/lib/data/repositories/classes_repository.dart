/// Classes Repository - synced with BH-EDU Web API (no broken `rooms(name)` joins)
library;

import 'dart:developer' as developer;
import '../../config/supabase_config.dart';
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

  /// Get all accessible classes via Web API (role-scoped: management sees all, teacher sees assigned)
  Future<List<ClassModel>> getClasses() async {
    try {
      final json = await _webApi.getJson('/api/classes', queryParameters: {'pageSize': '200'});
      final raw = json['data'] is List
          ? json['data'] as List
          : (json['data'] is Map<String, dynamic>
              ? (json['data']['data'] as List? ?? const [])
              : const []);
      return raw
          .whereType<Map<String, dynamic>>()
          .map((item) => ClassModel.fromJson(item))
          .toList();
    } catch (e) {
      developer.log('[ClassesRepository] getClasses API fallback: $e');
      final response = await supabase
          .from('classes')
          .select('*, teachers:profiles!teacher_id(full_name), subjects(name, code)')
          .order('name');
      return (response as List)
          .map((json) => ClassModel.fromJson(json as Map<String, dynamic>))
          .toList();
    }
  }

  /// Get classes scoped for the current user (delegates to Web API role scoping)
  Future<List<ClassModel>> getTeacherClasses(String teacherId) async {
    return getClasses();
  }

  /// Get a single class with details
  Future<ClassModel?> getClass(String classId) async {
    try {
      final json = await _webApi.getJson('/api/classes/$classId');
      final raw = json['class'] ?? json['data'];
      if (raw is Map<String, dynamic>) {
        return ClassModel.fromJson(raw);
      }
    } catch (e) {
      developer.log('[ClassesRepository] getClass API fallback: $e');
    }

    final response = await supabase
        .from('classes')
        .select('*, teachers:profiles!teacher_id(full_name), subjects(name, code)')
        .eq('id', classId)
        .maybeSingle();

    if (response == null) return null;
    return ClassModel.fromJson(response);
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

  /// Get class enrollment count
  Future<int> getEnrollmentCount(String classId) async {
    final response = await supabase
        .from('enrollments')
        .select('id')
        .eq('class_id', classId)
        .inFilter('status', ['enrolled', 'active'])
        .isFilter('deleted_at', null);

    return (response as List).length;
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
