/// Students Repository - synced with BH-EDU Web API
library;

import 'dart:developer' as developer;
import '../../core/services/web_api_client.dart';
import '../models/profile_model.dart';
import 'base_repository.dart';

class StudentsRepository extends BaseRepository {
  static const String tableName = 'profiles';
  final WebApiClient _webApi;

  StudentsRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get all students (prefers Web API with enriched active_classes & grade_level)
  Future<List<ProfileModel>> getStudents({
    int page = 1,
    int limit = 50,
    String? search,
    String? status,
    String? gradeLevel,
  }) async {
    return handleAsyncErrors(() async {
      developer.log('[StudentsRepository] Fetching students page $page');

      try {
        final params = <String, String>{
          'page': '$page',
          'limit': '$limit',
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          if (status != null && status.isNotEmpty) 'status': status,
          if (gradeLevel != null && gradeLevel.isNotEmpty) 'grade_level': gradeLevel,
        };
        final json = await _webApi.getJson('/api/students', queryParameters: params);
        final raw = json['students'] ?? json['data'];
        final list = raw is List
            ? raw
            : (raw is Map<String, dynamic> ? (raw['data'] as List? ?? []) : const []);
        return list
            .whereType<Map<String, dynamic>>()
            .map((item) => ProfileModel.fromJson(item))
            .toList();
      } catch (e) {
        developer.log('[StudentsRepository] Web API fallback: $e');
      }

      var query = supabase.from(tableName).select().eq('role', 'student');

      if (search != null && search.isNotEmpty) {
        query = query.or('full_name.ilike.%$search%,email.ilike.%$search%,student_code.ilike.%$search%');
      }
      if (status != null) {
        query = query.eq('status', status);
      }
      if (gradeLevel != null) {
        query = query.eq('grade_level', gradeLevel);
      }

      final response = await query
          .order('full_name')
          .range((page - 1) * limit, page * limit - 1);

      return (response as List)
          .map((json) => ProfileModel.fromJson(json as Map<String, dynamic>))
          .toList();
    });
  }

  /// Get a single student by ID
  Future<ProfileModel?> getStudent(String id) async {
    return handleAsyncErrors(() async {
      final response = await supabase
          .from(tableName)
          .select()
          .eq('id', id)
          .maybeSingle();

      if (response == null) return null;
      return ProfileModel.fromJson(response);
    });
  }

  /// Get students enrolled in a class (prefers Web API; fixes 'enrolled' status bug)
  Future<List<ProfileModel>> getStudentsInClass(String classId) async {
    return handleAsyncErrors(() async {
      try {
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
      } catch (e) {
        developer.log('[StudentsRepository] getStudentsInClass API fallback: $e');
      }

      // Direct fallback using production 'enrolled' (plus legacy 'active') status
      final enrollments = await supabase
          .from('enrollments')
          .select('student_id')
          .eq('class_id', classId)
          .inFilter('status', ['enrolled', 'active'])
          .isFilter('deleted_at', null);

      final studentIds = (enrollments as List)
          .map((e) => e['student_id'] as String?)
          .whereType<String>()
          .toSet()
          .toList();

      if (studentIds.isEmpty) return [];

      final response = await supabase
          .from(tableName)
          .select()
          .inFilter('id', studentIds)
          .eq('role', 'student')
          .order('full_name');

      return (response as List)
          .map((json) => ProfileModel.fromJson(json as Map<String, dynamic>))
          .toList();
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
    String? phone,
    String? gradeLevel,
    String? parentName,
    String? parentPhone,
    String? address,
  }) async {
    final parts = fullName.trim().split(RegExp(r'\s+'));
    final firstName = parts.isNotEmpty ? parts.last : fullName.trim();
    final lastName = parts.length > 1 ? parts.sublist(0, parts.length - 1).join(' ') : '';
    final json = await _webApi.postJson(
      '/api/admin/students',
      body: {
        'full_name': fullName.trim(),
        'first_name': firstName,
        'last_name': lastName,
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
        if (gradeLevel != null && gradeLevel.trim().isNotEmpty) 'grade_level': gradeLevel.trim(),
        if (parentName != null && parentName.trim().isNotEmpty) 'parent_name': parentName.trim(),
        if (parentPhone != null && parentPhone.trim().isNotEmpty) 'parent_phone': parentPhone.trim(),
        if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
      },
    );
    return json;
  }

  /// Create a new student with auth account (Admin only, legacy RPC)
  Future<String> createStudent({
    required String email,
    required String password,
    required String firstName,
    required String lastName,
    DateTime? dateOfBirth,
    String? address,
    String? phone,
  }) async {
    return handleAsyncErrors(() async {
      developer.log('[StudentsRepository] Creating student: $email');
      final response = await supabase.rpc('create_student_with_auth', params: {
        'p_email': email,
        'p_password': password,
        'p_first_name': firstName,
        'p_last_name': lastName,
        'p_date_of_birth': dateOfBirth?.toIso8601String().split('T')[0],
        'p_address': address,
        'p_phone': phone,
      });
      return response as String;
    });
  }

  /// Update student profile via Web API (PATCH /api/students/:id)
  Future<void> updateStudent(String id, Map<String, dynamic> data) async {
    return handleAsyncErrors(() async {
      developer.log('[StudentsRepository] Updating student: $id');
      try {
        await _webApi.patchJson('/api/students/$id', body: data);
        return;
      } catch (e) {
        developer.log('[StudentsRepository] updateStudent API fallback: $e');
      }
      await supabase.from(tableName).update(data).eq('id', id);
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
    return (json['note'] is Map<String, dynamic>)
        ? json['note'] as Map<String, dynamic>
        : json;
  }

  /// Delete student and auth account (Admin only)
  Future<void> deleteStudent(String profileId) async {
    return handleAsyncErrors(() async {
      developer.log('[StudentsRepository] Deleting student: $profileId');
      await supabase.rpc('delete_student_with_auth', params: {
        'p_profile_id': profileId,
      });
    });
  }
}
