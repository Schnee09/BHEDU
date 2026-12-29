/// Activity Log Model for audit_log table & Web /api/admin/audit-logs
library;

import 'package:equatable/equatable.dart';

/// Represents an activity/audit log entry
class ActivityModel extends Equatable {
  final String id;
  final String action; // create, update, delete, info, warning, error
  final String resourceType; // student, class, grade, attendance
  final String? resourceId;
  final String? userEmail;
  final String? message;
  final Map<String, dynamic>? newData;
  final DateTime createdAt;

  const ActivityModel({
    required this.id,
    required this.action,
    required this.resourceType,
    this.resourceId,
    this.userEmail,
    this.message,
    this.newData,
    required this.createdAt,
  });

  /// Safely parses both Web /api/admin/audit-logs ({id, type, message, user, timestamp})
  /// and raw DB rows ({id, action, resource_type, user_email, created_at}).
  factory ActivityModel.fromJson(Map<String, dynamic> json) {
    final rawTime =
        (json['created_at'] ?? json['timestamp'] ?? '').toString().trim();
    return ActivityModel(
      id: (json['id'] ?? '').toString(),
      action: (json['action'] ?? json['type'] ?? 'update').toString(),
      resourceType: (json['resource_type'] ?? json['category'] ?? 'system')
          .toString(),
      resourceId: json['resource_id'] as String?,
      userEmail: (json['user_email'] ?? json['user']) as String?,
      message: json['message'] as String?,
      newData: json['new_data'] is Map<String, dynamic>
          ? json['new_data'] as Map<String, dynamic>
          : null,
      createdAt: DateTime.tryParse(rawTime) ?? DateTime.now(),
    );
  }

  /// Get display label for action
  String get actionLabel {
    switch (action) {
      case 'create':
        return 'đã tạo';
      case 'update':
        return 'đã cập nhật';
      case 'delete':
        return 'đã xóa';
      case 'import':
        return 'đã nhập';
      default:
        return action;
    }
  }

  /// Get display label for resource type
  String get resourceLabel {
    switch (resourceType) {
      case 'student':
        return 'học sinh';
      case 'class':
        return 'lớp học';
      case 'grade':
        return 'điểm số';
      case 'attendance':
        return 'điểm danh';
      case 'user':
        return 'người dùng';
      default:
        return resourceType;
    }
  }

  @override
  List<Object?> get props => [
    id,
    action,
    resourceType,
    resourceId,
    userEmail,
    message,
    createdAt,
  ];
}
