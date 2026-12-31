/// Profile Model
/// Central entity for all users (Admin, Staff, Teacher, Student)
/// Maps to 'profiles' table in Supabase
library;

import '../../core/constants/app_constants.dart';

class ProfileModel {
  final String id;
  final String? userId;
  final String firstName;
  final String lastName;
  final String fullName;
  final String email;
  final String? personalEmail;
  final String? phone;
  final DateTime? dateOfBirth;
  final String? gender;
  final String? address;
  final String? avatarUrl;
  final UserRole role;
  final StudentStatus status;
  final String? gradeLevel; // "Lớp 10", "11", "12"
  final List<String> activeClasses;
  final String? studentCode;
  final String? bio;
  final String? parentName;
  final String? parentPhone;
  final String? notes;
  final DateTime createdAt;
  final DateTime updatedAt;

  // Helpers
  String get initial => fullName.isNotEmpty ? fullName[0].toUpperCase() : '?';
  bool get isStudent => role == UserRole.student;
  bool get isParent => role == UserRole.parent;
  bool get isTeacher => role == UserRole.teacher || role == UserRole.tutor;
  bool get isAdmin =>
      role == UserRole.admin || role == UserRole.superAdmin || role == UserRole.owner;
  bool get isOwner => role == UserRole.owner || role == UserRole.superAdmin;
  bool get isStaff => role == UserRole.staff;
  bool get isManagement => role.isManagement;

  ProfileModel({
    required this.id,
    this.userId,
    required this.firstName,
    required this.lastName,
    required this.fullName,
    required this.email,
    this.personalEmail,
    this.phone,
    this.dateOfBirth,
    this.gender,
    this.address,
    this.avatarUrl,
    required this.role,
    required this.status,
    this.gradeLevel,
    this.activeClasses = const [],
    this.studentCode,
    this.bio,
    this.parentName,
    this.parentPhone,
    this.notes,
    required this.createdAt,
    required this.updatedAt,
  });

  factory ProfileModel.fromJson(Map<String, dynamic> json) {
    final rawClasses = json['active_classes'];
    final parsedClasses = rawClasses is List
        ? rawClasses.whereType<String>().where((s) => s.trim().isNotEmpty).toList()
        : const <String>[];
    return ProfileModel(
      id: (json['id'] as String?) ?? '',
      userId: json['user_id'] as String?,
      firstName: json['first_name'] as String? ?? '',
      lastName: json['last_name'] as String? ?? '',
      fullName: json['full_name'] as String? ?? '',
      email: json['email'] as String? ?? '',
      personalEmail: json['personal_email'] as String?,
      phone: json['phone'] as String?,
      dateOfBirth: json['date_of_birth'] != null 
          ? DateTime.tryParse(json['date_of_birth'] as String) 
          : null,
      gender: json['gender'] as String?,
      address: json['address'] as String?,
      avatarUrl: (json['photo_url'] ?? json['avatar_url']) as String?,
      role: UserRole.fromString(json['role'] as String? ?? 'student'),
      status: StudentStatus.fromString(json['status'] as String? ?? 'active'),
      gradeLevel: json['grade_level'] as String?,
      activeClasses: parsedClasses,
      studentCode: json['student_code'] as String?,
      bio: json['bio'] as String?,
      parentName: json['parent_name'] as String?,
      parentPhone: json['parent_phone'] as String?,
      notes: json['notes'] as String?,
      createdAt: DateTime.tryParse(json['created_at'] as String? ?? '') ?? DateTime.now(),
      updatedAt: DateTime.tryParse(json['updated_at'] as String? ?? '') ?? DateTime.now(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'user_id': userId,
      'first_name': firstName,
      'last_name': lastName,
      'full_name': fullName,
      'email': email,
      'personal_email': personalEmail,
      'phone': phone,
      'date_of_birth': dateOfBirth?.toIso8601String(),
      'gender': gender,
      'address': address,
      'photo_url': avatarUrl,
      'avatar_url': avatarUrl,
      'role': role.value,
      'status': status.value,
      'grade_level': gradeLevel,
      'active_classes': activeClasses,
      'student_code': studentCode,
      'bio': bio,
      'parent_name': parentName,
      'parent_phone': parentPhone,
      'notes': notes,
      'created_at': createdAt.toIso8601String(),
      'updated_at': updatedAt.toIso8601String(),
    };
  }
}
