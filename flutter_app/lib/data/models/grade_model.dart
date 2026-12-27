/// Grade model matching grades table with Vietnamese categories
library;

import 'package:equatable/equatable.dart';
import '../../core/constants/app_constants.dart';

class GradeModel extends Equatable {
  final String id;
  final String studentId;
  final String? classId;
  final String? subjectId;
  final GradeCategory category;
  final double score;
  final double? maxScore;
  final String? notes;
  final String? gradedBy;
  final String? gradedAt;
  final String? semester;
  final String? academicYear;
  final DateTime? createdAt;

  // Joined data
  final String? studentName;
  final String? subjectName;
  final String? subjectCode;
  final String? className;

  const GradeModel({
    required this.id,
    required this.studentId,
    this.classId,
    this.subjectId,
    required this.category,
    required this.score,
    this.maxScore = 10.0,
    this.notes,
    this.gradedBy,
    this.gradedAt,
    this.semester,
    this.academicYear,
    this.createdAt,
    this.studentName,
    this.subjectName,
    this.subjectCode,
    this.className,
  });

  /// Score percentage
  double get percentage => maxScore != null && maxScore! > 0 
      ? (score / maxScore!) * 100 
      : 0;

  /// Vietnamese grade label
  String get gradeLabel {
    if (score >= 9) return 'Giỏi';
    if (score >= 7) return 'Khá';
    if (score >= 5) return 'Trung bình';
    return 'Yếu';
  }

  /// Create from Web API or Supabase JSON
  factory GradeModel.fromJson(Map<String, dynamic> json) {
    final subjectMap = json['subject'] is Map<String, dynamic>
        ? json['subject'] as Map<String, dynamic>
        : (json['subjects'] is Map<String, dynamic>
            ? json['subjects'] as Map<String, dynamic>
            : null);
    final classMap = json['class'] is Map<String, dynamic>
        ? json['class'] as Map<String, dynamic>
        : (json['classes'] is Map<String, dynamic>
            ? json['classes'] as Map<String, dynamic>
            : null);
    final studentMap = json['student'] is Map<String, dynamic>
        ? json['student'] as Map<String, dynamic>
        : (json['profiles'] is Map<String, dynamic>
            ? json['profiles'] as Map<String, dynamic>
            : null);
    final rawScore = json['score'] ?? json['points_earned'];

    return GradeModel(
      id: (json['id'] as String?) ?? '',
      studentId: (json['student_id'] as String?) ?? '',
      classId: json['class_id'] as String?,
      subjectId: (json['subject_id'] as String?) ?? (subjectMap?['id'] as String?),
      category: GradeCategory.fromString(
        (json['component_type'] ?? json['category'] ?? 'oral').toString(),
      ),
      score: (rawScore as num?)?.toDouble() ?? 0,
      maxScore: (json['max_score'] as num?)?.toDouble() ?? 10.0,
      notes: (json['feedback'] ?? json['notes']) as String?,
      gradedBy: json['graded_by'] as String?,
      gradedAt: json['graded_at'] as String?,
      semester: json['semester'] as String?,
      academicYear: json['academic_year'] is Map
          ? (json['academic_year'] as Map)['name'] as String?
          : json['academic_year'] as String?,
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
      studentName: studentMap?['full_name'] as String?,
      subjectName: subjectMap?['name'] as String?,
      subjectCode: subjectMap?['code'] as String?,
      className: classMap?['name'] as String?,
    );
  }

  /// Convert to JSON
  Map<String, dynamic> toJson() {
    return {
      'student_id': studentId,
      'class_id': classId,
      'subject_id': subjectId,
      'category': category.value,
      'score': score,
      'max_score': maxScore,
      'notes': notes,
      'graded_by': gradedBy,
      'graded_at': gradedAt,
      'semester': semester,
      'academic_year': academicYear,
    };
  }

  @override
  List<Object?> get props => [
    id, studentId, classId, subjectId, category, score, maxScore,
    notes, gradedBy, gradedAt, semester, academicYear, createdAt,
    studentName, subjectName, className,
  ];
}
