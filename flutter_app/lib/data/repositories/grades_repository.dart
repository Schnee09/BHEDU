/// Grades Repository - synced with BH-EDU Web API (/api/grades, /api/grades/vietnamese-entry, /api/subjects, /api/reports/grades)
library;

import '../../core/services/web_api_client.dart';
import '../models/grade_model.dart';

class SubjectOption {
  final String id;
  final String name;
  final String code;

  const SubjectOption({
    required this.id,
    required this.name,
    required this.code,
  });

  factory SubjectOption.fromJson(Map<String, dynamic> json) {
    return SubjectOption(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      code: (json['code'] as String?) ?? '',
    );
  }
}

class StudentVietnameseGradeRow {
  final String studentId;
  final String? studentCode;
  final String fullName;
  double? midterm;
  double? finalScore;
  double? average;

  StudentVietnameseGradeRow({
    required this.studentId,
    this.studentCode,
    required this.fullName,
    this.midterm,
    this.finalScore,
    this.average,
  });

  factory StudentVietnameseGradeRow.fromJson(Map<String, dynamic> json) {
    final gradesMap = json['grades'] is Map<String, dynamic>
        ? json['grades'] as Map<String, dynamic>
        : const <String, dynamic>{};
    return StudentVietnameseGradeRow(
      studentId: (json['id'] ?? json['student_id'] ?? '').toString(),
      studentCode: json['student_code'] as String?,
      fullName: (json['full_name'] as String?) ?? 'Học sinh',
      midterm: (gradesMap['midterm'] as num?)?.toDouble(),
      finalScore: (gradesMap['final'] as num?)?.toDouble(),
      average: (gradesMap['average'] as num?)?.toDouble(),
    );
  }

  double? get computedAverage {
    if (midterm != null && finalScore != null) {
      return (((midterm! + finalScore!) / 2) * 10).round() / 10;
    }
    if (midterm != null) return midterm;
    if (finalScore != null) return finalScore;
    return average;
  }
}

class GradesRepository {
  final WebApiClient _webApi;

  GradesRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  String? _normalizeSemesterParam(String? semester) {
    if (semester == null) return null;
    final trimmed = semester.trim();
    if (trimmed.isEmpty || trimmed == 'Cả năm' || trimmed == 'Tất cả') return null;
    if (trimmed == 'Học kỳ 1' || trimmed.toUpperCase() == 'HK1' || trimmed == '1') {
      return 'HK1';
    }
    if (trimmed == 'Học kỳ 2' || trimmed.toUpperCase() == 'HK2' || trimmed == '2') {
      return 'HK2';
    }
    return trimmed;
  }

  /// Get grades for a student via Web API
  Future<List<GradeModel>> getStudentGrades({
    required String studentId,
    String? semester,
    String? classId,
    String? academicYear,
  }) async {
    final semParam = _normalizeSemesterParam(semester);
    final params = <String, String>{
      if (studentId.isNotEmpty) 'student_id': studentId,
      if (classId != null && classId.isNotEmpty) 'class_id': classId,
      if (semParam != null) 'semester': semParam,
      'limit': '100',
    };

    final json = await _webApi.getJson('/api/grades', queryParameters: params);
    final raw = json['data'];
    final list = raw is List ? raw : const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map((item) => GradeModel.fromJson(item))
        .toList();
  }

  /// Get grades grouped by subject for display
  Future<Map<String, List<GradeModel>>> getGradesGroupedBySubject({
    required String studentId,
    String? semester,
    String? academicYear,
  }) async {
    final grades = await getStudentGrades(
      studentId: studentId,
      semester: semester,
      academicYear: academicYear,
    );

    final grouped = <String, List<GradeModel>>{};
    for (final grade in grades) {
      final subjectName = grade.subjectName ?? 'Môn học khác';
      grouped.putIfAbsent(subjectName, () => []);
      grouped[subjectName]!.add(grade);
    }

    return grouped;
  }

  /// Calculate weighted average grade for a student
  Future<double> calculateAverage({
    required String studentId,
    String? semester,
    String? academicYear,
  }) async {
    final grades = await getStudentGrades(
      studentId: studentId,
      semester: semester,
      academicYear: academicYear,
    );

    if (grades.isEmpty) return 0;

    double totalWeighted = 0;
    int totalWeight = 0;

    for (final grade in grades) {
      totalWeighted += grade.score * grade.category.weight;
      totalWeight += grade.category.weight;
    }

    return totalWeight > 0 ? totalWeighted / totalWeight : 0;
  }

  /// Fetch active subjects list from Web API
  Future<List<SubjectOption>> getSubjects() async {
    final json = await _webApi.getJson('/api/subjects');
    final raw = json['subjects'] ?? json['data'];
    final list = raw is List ? raw : const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map((item) => SubjectOption.fromJson(item))
        .where((s) => s.code.isNotEmpty)
        .toList();
  }

  /// Load Vietnamese grade entry sheet (Midterm/Final) for a class, subject, and semester
  Future<List<StudentVietnameseGradeRow>> getVietnameseClassGrades({
    required String classId,
    required String subjectCode,
    required String semester,
  }) async {
    final semParam = _normalizeSemesterParam(semester) ?? 'HK1';
    final json = await _webApi.getJson(
      '/api/grades/vietnamese-entry',
      queryParameters: {
        'class_id': classId,
        'subject_code': subjectCode,
        'semester': semParam,
      },
    );
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    final raw = data['students'] ?? json['students'];
    final list = raw is List ? raw : const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map((item) => StudentVietnameseGradeRow.fromJson(item))
        .where((r) => r.studentId.isNotEmpty)
        .toList();
  }

  /// Save Vietnamese grade entry sheet (Midterm x2 / Final x3) atomically via Web API
  Future<int> saveVietnameseClassGrades({
    required String classId,
    required String subjectCode,
    required String semester,
    required List<StudentVietnameseGradeRow> rows,
  }) async {
    final semParam = _normalizeSemesterParam(semester) ?? 'HK1';
    final json = await _webApi.postJson(
      '/api/grades/vietnamese-entry',
      body: {
        'class_id': classId,
        'subject_code': subjectCode,
        'semester': semParam,
        'students': rows
            .map(
              (r) => {
                'student_id': r.studentId,
                'grades': {
                  'midterm': r.midterm,
                  'final': r.finalScore,
                },
              },
            )
            .toList(),
      },
    );
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    return (data['count'] as num?)?.toInt() ?? rows.length;
  }

  /// Fetch class grade statistics report
  Future<Map<String, dynamic>> getClassGradeReport(String classId) async {
    final json = await _webApi.getJson(
      '/api/reports/grades',
      queryParameters: {'classId': classId},
    );
    return json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
  }

  /// Legacy compatibility helper — routes to POST /api/grades
  Future<GradeModel> enterGrade({
    required String studentId,
    required String classId,
    required String subjectId,
    required String category,
    required double score,
    String? notes,
    String? gradedBy,
    String? semester,
    String? academicYear,
  }) async {
    final semParam = _normalizeSemesterParam(semester) ?? 'HK1';
    final json = await _webApi.postJson(
      '/api/grades',
      body: {
        'student_id': studentId,
        'class_id': classId,
        if (subjectId.isNotEmpty) 'subject_id': subjectId,
        'component_type': category,
        'score': score,
        if (notes != null && notes.isNotEmpty) 'feedback': notes,
        'semester': semParam,
      },
    );
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    return GradeModel.fromJson(data);
  }

  /// Legacy compatibility helper — routes to GET /api/grades
  Future<List<GradeModel>> getClassGradesByCategory({
    required String classId,
    required String category,
    String? subjectId,
  }) async {
    final json = await _webApi.getJson(
      '/api/grades',
      queryParameters: {
        'class_id': classId,
        'component_type': category,
        if (subjectId != null && subjectId.isNotEmpty) 'subject_id': subjectId,
        'limit': '100',
      },
    );
    final raw = json['data'];
    final list = raw is List ? raw : const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map((item) => GradeModel.fromJson(item))
        .toList();
  }
}
