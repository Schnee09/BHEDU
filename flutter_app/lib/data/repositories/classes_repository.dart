/// Classes Repository - strictly synced with BH-EDU Web API
/// Handles pageSize=20 backend default by fetching all pages in parallel,
/// and falls back to /api/classes/:classId/enrollments when /students roster is empty.
library;

import '../../core/services/cache_service.dart';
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

  /// Get all accessible classes via Web API.
  /// Note: Backend `ClassRepository.findAll` reads `pageSize` (default 20), so we
  /// inspect `pagination.totalPages` / `pagination.total` and fetch remaining pages in parallel.
  /// Saves result locally and serves cached classes on offline errors (statusCode == 0).
  Future<List<ClassModel>> getClasses() async {
    try {
      final firstJson = await _webApi.getJson(
        '/api/classes',
        queryParameters: {'page': '1', 'limit': '100'},
      );
      final byId = <String, ClassModel>{};
      for (final c in _parseClassList(firstJson)) {
        if (c.id.isNotEmpty) byId[c.id] = c;
      }

      final pagination = firstJson['pagination'];
      int totalPages = 1;
      if (pagination is Map) {
        final rawTotalPages = (pagination['totalPages'] as num?)?.toInt();
        final total = (pagination['total'] as num?)?.toInt() ?? byId.length;
        final pageSize = (pagination['pageSize'] as num?)?.toInt() ?? (byId.isNotEmpty ? byId.length : 20);
        if (rawTotalPages != null && rawTotalPages > 1) {
          totalPages = rawTotalPages;
        } else if (total > byId.length && pageSize > 0) {
          totalPages = (total + pageSize - 1) ~/ pageSize;
        }
      }

      if (totalPages > 1) {
        final cappedPages = totalPages.clamp(1, 10);
        final futures = <Future<Map<String, dynamic>>>[];
        for (int page = 2; page <= cappedPages; page++) {
          futures.add(
            _webApi.getJson(
              '/api/classes',
              queryParameters: {'page': '$page', 'limit': '100'},
            ),
          );
        }
        final responses = await Future.wait(futures);
        for (final res in responses) {
          for (final c in _parseClassList(res)) {
            if (c.id.isNotEmpty) byId[c.id] = c;
          }
        }
      }

      final classes = byId.values.toList()..sort((a, b) => a.name.compareTo(b.name));
      await CacheService.saveList(
        CacheKeys.classes,
        classes.map((c) => c.toJson()).toList(),
      );
      await CacheService.updateLastSync();
      CacheService.markOfflineFallback(false);
      return classes;
    } on WebApiException catch (e) {
      if (e.statusCode == 0) {
        final cached = CacheService.getList(CacheKeys.classes);
        if (cached != null && cached.isNotEmpty) {
          CacheService.markOfflineFallback(true);
          return cached.map((item) => ClassModel.fromJson(item)).toList();
        }
      }
      rethrow;
    }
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

  List<ProfileModel> _parseStudentItems(List<dynamic> rawList, {bool onlyActive = false}) {
    final parsed = <ProfileModel>[];
    for (final item in rawList) {
      if (item is! Map<String, dynamic>) continue;
      if (onlyActive) {
        final status = (item['status'] as String? ?? 'enrolled').toLowerCase();
        if (status != 'enrolled' && status != 'active') continue;
      }
      final normalized = Map<String, dynamic>.from(item);
      final id = (item['student_id'] ?? item['id'] ?? '').toString();
      if (id.isEmpty) continue;
      normalized['id'] = id;
      parsed.add(ProfileModel.fromJson(normalized));
    }
    return parsed;
  }

  /// Fallback roster loader from `/api/classes/:classId/enrollments`
  /// (does not drop rows with future/null `enrollment_date`).
  Future<List<ProfileModel>> getEnrollmentsRoster(String classId) async {
    final json = await _webApi.getJson('/api/classes/$classId/enrollments');
    final raw = json['enrollments'] ?? json['data'];
    if (raw is! List) return const [];
    final active = _parseStudentItems(raw, onlyActive: true);
    if (active.isNotEmpty) return active;
    return raw
        .whereType<Map<String, dynamic>>()
        .where((item) {
          final status = (item['status'] as String? ?? '').toLowerCase();
          return status != 'dropped' && status != 'withdrawn' && status != 'transferred';
        })
        .map((item) {
          final normalized = Map<String, dynamic>.from(item);
          normalized['id'] = (item['student_id'] ?? item['id'] ?? '').toString();
          return ProfileModel.fromJson(normalized);
        })
        .where((p) => p.id.isNotEmpty)
        .toList();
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
    final byId = <String, ProfileModel>{};
    for (final s in _parseStudentItems(rawStudents)) {
      byId[s.id] = s;
    }

    // If roster looks empty or smaller than `enrolledCount`, merge from `/enrollments`
    if (byId.isEmpty || (classModel.enrolledCount ?? 0) > byId.length) {
      try {
        final fallbackRoster = await getEnrollmentsRoster(classId);
        for (final s in fallbackRoster) {
          byId.putIfAbsent(s.id, () => s);
        }
      } catch (_) {}
    }

    final students = byId.values.toList()
      ..sort((a, b) => a.fullName.compareTo(b.fullName));

    final rawTimetable = rawClass['timetable'] is List ? rawClass['timetable'] as List : const [];
    final timetable = rawTimetable.whereType<Map<String, dynamic>>().toList();

    return ClassDetailBundle(
      classModel: classModel,
      students: students,
      timetable: timetable,
    );
  }

  /// Enroll a student into a class via Web API (POST /api/admin/enrollments)
  Future<void> enrollStudent({
    required String classId,
    required String studentId,
    String? enrollmentDate,
  }) async {
    await _webApi.postJson(
      '/api/admin/enrollments',
      body: {
        'class_id': classId,
        'student_id': studentId,
        if (enrollmentDate != null && enrollmentDate.isNotEmpty) 'enrollment_date': enrollmentDate,
      },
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
