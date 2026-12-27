/// Class model matching classes table
library;

import 'package:equatable/equatable.dart';

class ClassModel extends Equatable {
  final String id;
  final String name;
  final String? description;
  final String? teacherId;
  final String? subjectId;
  final String? roomId;
  final String? academicYear;
  final String? semester;
  final int? capacity;
  final int? enrolledCount;
  final bool isActive;
  final DateTime? createdAt;

  // Joined data
  final String? teacherName;
  final String? subjectName;
  final String? subjectCode;
  final String? roomName;
  final String? schedule;

  const ClassModel({
    required this.id,
    required this.name,
    this.description,
    this.teacherId,
    this.subjectId,
    this.roomId,
    this.academicYear,
    this.semester,
    this.capacity,
    this.enrolledCount,
    this.isActive = true,
    this.createdAt,
    this.teacherName,
    this.subjectName,
    this.subjectCode,
    this.roomName,
    this.schedule,
  });

  /// Create from Web API or Supabase JSON
  factory ClassModel.fromJson(Map<String, dynamic> json) {
    final subjectMap = json['subject'] is Map<String, dynamic>
        ? json['subject'] as Map<String, dynamic>
        : (json['subjects'] is Map<String, dynamic>
            ? json['subjects'] as Map<String, dynamic>
            : null);
    final teacherMap = json['teacher'] is Map<String, dynamic>
        ? json['teacher'] as Map<String, dynamic>
        : (json['teachers'] is Map<String, dynamic>
            ? json['teachers'] as Map<String, dynamic>
            : null);
    final rawRoom = json['room'];
    final roomFromMap = json['rooms'] is Map<String, dynamic>
        ? (json['rooms'] as Map<String, dynamic>)['name'] as String?
        : null;
    final countFromObj = json['_count'] is Map<String, dynamic>
        ? (json['_count'] as Map<String, dynamic>)['enrollments']
        : null;
    final rawCount =
        json['enrolled_count'] ?? json['student_count'] ?? json['enrollment_count'] ?? countFromObj;

    return ClassModel(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      description: json['description'] as String?,
      teacherId: json['teacher_id'] as String?,
      subjectId: (json['subject_id'] as String?) ?? (subjectMap?['id'] as String?),
      roomId: json['room_id'] as String?,
      academicYear: json['academic_year'] is Map
          ? (json['academic_year'] as Map)['name'] as String?
          : json['academic_year'] as String?,
      semester: json['semester'] as String?,
      capacity: (json['capacity'] as num?)?.toInt(),
      enrolledCount: (rawCount as num?)?.toInt(),
      isActive: json['is_active'] as bool? ?? (json['status'] != 'inactive'),
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
      teacherName: teacherMap?['full_name'] as String?,
      subjectName: subjectMap?['name'] as String?,
      subjectCode: subjectMap?['code'] as String?,
      roomName: (rawRoom is String && rawRoom.isNotEmpty) ? rawRoom : roomFromMap,
      schedule: json['schedule'] as String?,
    );
  }

  /// Convert to JSON (lossless for offline caching via ClassModel.fromJson)
  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'description': description,
      'teacher_id': teacherId,
      'subject_id': subjectId,
      'room_id': roomId,
      'room': roomName,
      'schedule': schedule,
      'academic_year': academicYear,
      'semester': semester,
      'capacity': capacity,
      'enrolled_count': enrolledCount,
      'is_active': isActive,
      'created_at': createdAt?.toIso8601String(),
      if (teacherName != null) 'teacher': {'full_name': teacherName},
      if (subjectName != null || subjectCode != null)
        'subject': {
          if (subjectId != null) 'id': subjectId,
          if (subjectName != null) 'name': subjectName,
          if (subjectCode != null) 'code': subjectCode,
        },
    };
  }

  @override
  List<Object?> get props => [
    id, name, description, teacherId, subjectId, roomId, academicYear,
    semester, capacity, enrolledCount, isActive, createdAt,
    teacherName, subjectName, roomName,
  ];
}
