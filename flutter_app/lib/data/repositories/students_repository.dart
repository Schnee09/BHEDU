/// Students Repository - strictly synced with BH-EDU Web API (no broken PostgREST fallbacks)
library;

import 'dart:developer' as developer;
import '../../core/services/cache_service.dart';
import '../../core/services/web_api_client.dart';
import '../models/profile_model.dart';
import 'base_repository.dart';

class StudentsRepository extends BaseRepository {
  final WebApiClient _webApi;

  StudentsRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get all students via Web API (clamps limit <= 100 to match Zod schema).
  /// Caches page-1 unfiltered list locally and serves cached students when offline (statusCode == 0).
  Future<List<ProfileModel>> getStudents({
    int page = 1,
    int limit = 50,
    String? search,
    String? status,
    String? gradeLevel,
  }) async {
    return handleAsyncErrors(() async {
      final safeLimit = limit.clamp(1, 100);
      final isUnfilteredFirstPage =
          page == 1 && (search == null || search.trim().isEmpty) && status == null && gradeLevel == null;
      developer.log('[StudentsRepository] Fetching students page $page (limit $safeLimit)');

      try {
        final params = <String, String>{
          'page': '$page',
          'limit': '$safeLimit',
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          if (status != null && status.isNotEmpty) 'status': status,
          if (gradeLevel != null && gradeLevel.isNotEmpty) 'grade_level': gradeLevel,
        };
        final json = await _webApi.getJson('/api/students', queryParameters: params);
        final raw = json['students'] ?? json['data'];
        final list = raw is List
            ? raw
            : (raw is Map<String, dynamic> ? (raw['data'] as List? ?? []) : const []);
        final parsed = list
            .whereType<Map<String, dynamic>>()
            .map((item) => ProfileModel.fromJson(item))
            .toList();
        if (isUnfilteredFirstPage && parsed.isNotEmpty) {
          await CacheService.saveList(
            CacheKeys.students,
            parsed.map((s) => s.toJson()).toList(),
          );
          await CacheService.updateLastSync();
        }
        CacheService.markOfflineFallback(false);
        return parsed;
      } on WebApiException catch (e) {
        if (e.statusCode == 0) {
          final cached = CacheService.getList(CacheKeys.students);
          if (cached != null) {
            CacheService.markOfflineFallback(true);
            final q = search?.trim().toLowerCase() ?? '';
            return cached
                .map((item) => ProfileModel.fromJson(item))
                .where((s) {
                  if (status != null && status.isNotEmpty && s.status.value != status) return false;
                  if (gradeLevel != null && gradeLevel.isNotEmpty && s.gradeLevel != gradeLevel) return false;
                  if (q.isNotEmpty) {
                    final hay = '${s.fullName} ${s.studentCode ?? ''} ${s.email}'.toLowerCase();
                    if (!hay.contains(q)) return false;
                  }
                  return true;
                })
                .toList();
          }
        }
        rethrow;
      }
    });
  }

  /// Get a single student by ID via Web API (/api/students/:id)
  Future<ProfileModel?> getStudent(String id) async {
    return handleAsyncErrors(() async {
      final json = await _webApi.getJson('/api/students/$id');
      final raw = json['data'] ?? json['student'];
      if (raw is Map<String, dynamic>) {
        return ProfileModel.fromJson(raw);
      }
      return null;
    });
  }

  /// Get students enrolled in a class via Web API (`/api/classes/:classId/students`),
  /// automatically falling back to `/api/classes/:classId/enrollments` if empty
  /// (handles enrollments with future or unset `enrollment_date`).
  Future<List<ProfileModel>> getStudentsInClass(String classId) async {
    return handleAsyncErrors(() async {
      final json = await _webApi.getJson('/api/classes/$classId/students');
      final raw = json['students'] ?? json['data'];
      final list = raw is List
          ? raw
          : (raw is Map<String, dynamic> ? (raw['students'] as List? ?? []) : const []);
      final parsed = <ProfileModel>[];
      for (final item in list) {
        if (item is Map<String, dynamic>) {
          final normalized = Map<String, dynamic>.from(item);
          normalized['id'] = (item['student_id'] ?? item['id'] ?? '').toString();
          if ((normalized['id'] as String).isNotEmpty) {
            parsed.add(ProfileModel.fromJson(normalized));
          }
        }
      }
      if (parsed.isNotEmpty) return parsed;

      // Fallback to complete enrollments roster (active only)
      try {
        final enrJson = await _webApi.getJson('/api/classes/$classId/enrollments');
        final enrRaw = enrJson['enrollments'] ?? enrJson['data'];
        if (enrRaw is List) {
          final active = <ProfileModel>[];
          for (final item in enrRaw) {
            if (item is! Map<String, dynamic>) continue;
            final status = (item['status'] as String? ?? 'enrolled').toLowerCase();
            if (status != 'enrolled' && status != 'active') continue;
            final normalized = Map<String, dynamic>.from(item);
            final id = (item['student_id'] ?? item['id'] ?? '').toString();
            if (id.isEmpty) continue;
            normalized['id'] = id;
            active.add(ProfileModel.fromJson(normalized));
          }
          if (active.isNotEmpty) return active;
        }
      } catch (_) {}

      return const [];
    });
  }

  /// Search students
  Future<List<ProfileModel>> searchStudents(String query) async {
    return getStudents(search: query, limit: 20);
  }

  /// Create a new student via Web API (POST /api/admin/students)
  /// Returns created payload including `student_code` and `tempPassword`.
  Future<Map<String, dynamic>> createStudentViaApi({
    required String fullName,
    String? email,
    String? password,
    String? phone,
    String? dateOfBirth,
    String? gradeLevel,
    String? parentName,
    String? parentPhone,
    String? address,
  }) async {
    final parts = fullName.trim().split(RegExp(r'\s+'));
    final firstName = parts.isNotEmpty ? parts.last : fullName.trim();
    final lastName = parts.length > 1 ? parts.sublist(0, parts.length - 1).join(' ') : '';
    return _webApi.postJson(
      '/api/admin/students',
      body: {
        'full_name': fullName.trim(),
        'first_name': firstName,
        'last_name': lastName,
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
        if (password != null && password.trim().isNotEmpty) 'password': password.trim(),
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
        if (dateOfBirth != null && dateOfBirth.trim().isNotEmpty)
          'date_of_birth': dateOfBirth.trim(),
        if (gradeLevel != null && gradeLevel.trim().isNotEmpty) 'grade_level': gradeLevel.trim(),
        if (parentName != null && parentName.trim().isNotEmpty) 'parent_name': parentName.trim(),
        if (parentPhone != null && parentPhone.trim().isNotEmpty) 'parent_phone': parentPhone.trim(),
        if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
      },
    );
  }

  /// Create a new student with auth account (Admin only, routes to Web API)
  Future<String> createStudent({
    required String email,
    required String password,
    required String firstName,
    required String lastName,
    DateTime? dateOfBirth,
    String? address,
    String? phone,
  }) async {
    final res = await createStudentViaApi(
      fullName: '$lastName $firstName'.trim(),
      email: email,
      phone: phone,
      address: address,
    );
    final data = res['data'] is Map<String, dynamic> ? res['data'] as Map<String, dynamic> : res;
    return (data['id'] ?? '').toString();
  }

  /// Update student profile via Web API (PATCH /api/students/:id)
  Future<void> updateStudent(String id, Map<String, dynamic> data) async {
    return handleAsyncErrors(() async {
      await _webApi.patchJson('/api/students/$id', body: data);
    });
  }

  /// Fetch notes for a student (GET /api/students/:id/notes)
  Future<List<Map<String, dynamic>>> getStudentNotes(String studentId) async {
    final json = await _webApi.getJson('/api/students/$studentId/notes');
    final raw = json['notes'] ?? json['data'];
    if (raw is List) {
      return raw.whereType<Map<String, dynamic>>().toList();
    }
    return const [];
  }

  /// Add a note for a student (POST /api/students/:id/notes)
  Future<Map<String, dynamic>> addStudentNote(String studentId, String content) async {
    final json = await _webApi.postJson(
      '/api/students/$studentId/notes',
      body: {'content': content.trim()},
    );
    return (json['note'] is Map<String, dynamic>) ? json['note'] as Map<String, dynamic> : json;
  }

  /// Archive student via Web API (DELETE /api/students/:id)
  Future<void> deleteStudent(String profileId) async {
    return handleAsyncErrors(() async {
      await _webApi.deleteJson('/api/students/$profileId');
    });
  }
}
