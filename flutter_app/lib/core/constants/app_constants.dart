/// Application-wide constants
library;

/// User role enum matching web application (8 roles)
enum UserRole {
  superAdmin('super_admin', 'Quản trị hệ thống'),
  owner('owner', 'Chủ trung tâm'),
  admin('admin', 'Quản trị viên'),
  staff('staff', 'Lễ tân / Nhân sự'),
  teacher('teacher', 'Giáo viên'),
  tutor('tutor', 'Gia sư / Học kèm'),
  parent('parent', 'Phụ huynh'),
  student('student', 'Học sinh');

  const UserRole(this.value, this.labelVi);
  final String value;
  final String labelVi;

  bool get isManagement =>
      this == UserRole.superAdmin ||
      this == UserRole.owner ||
      this == UserRole.admin ||
      this == UserRole.staff;

  bool get isTeaching => this == UserRole.teacher || this == UserRole.tutor;

  static UserRole fromString(String role) {
    final normalized = role.toLowerCase().trim();
    return UserRole.values.firstWhere(
      (r) => r.value == normalized,
      orElse: () => UserRole.student,
    );
  }
}

/// Attendance status enum
enum AttendanceStatus {
  present('present', 'Có mặt'),
  absent('absent', 'Vắng mặt'),
  late('late', 'Đi trễ'),
  excused('excused', 'Có phép');
  
  const AttendanceStatus(this.value, this.labelVi);
  final String value;
  final String labelVi;
  
  static AttendanceStatus fromString(String status) {
    return AttendanceStatus.values.firstWhere(
      (s) => s.value == status.toLowerCase(),
      orElse: () => AttendanceStatus.absent,
    );
  }
}

/// Vietnamese grade categories
enum GradeCategory {
  oral('oral', 'Miệng', 1),
  quiz15('15min', '15 phút', 1),
  oneperiod('1period', '1 tiết', 2),
  midterm('midterm', 'Giữa kỳ', 2),
  final_('final', 'Cuối kỳ', 3);
  
  const GradeCategory(this.value, this.labelVi, this.weight);
  final String value;
  final String labelVi;
  final int weight;
  
  static GradeCategory fromString(String category) {
    final normalized = category.toLowerCase().trim();
    switch (normalized) {
      case 'oral':
        return GradeCategory.oral;
      case '15min':
      case 'fifteen_min':
      case 'quiz':
        return GradeCategory.quiz15;
      case '1period':
      case 'one_period':
      case 'test':
        return GradeCategory.oneperiod;
      case 'midterm':
      case 'mid_term':
        return GradeCategory.midterm;
      case 'final':
      case 'final_exam':
        return GradeCategory.final_;
      default:
        return GradeCategory.values.firstWhere(
          (c) => c.value == normalized,
          orElse: () => GradeCategory.oral,
        );
    }
  }
}

/// Student status
enum StudentStatus {
  active('active', 'Đang học'),
  inactive('inactive', 'Nghỉ học'),
  graduated('graduated', 'Đã tốt nghiệp'),
  transferred('transferred', 'Đã chuyển trường'),
  suspended('suspended', 'Đình chỉ');
  
  const StudentStatus(this.value, this.labelVi);
  final String value;
  final String labelVi;
  
  static StudentStatus fromString(String status) {
    return StudentStatus.values.firstWhere(
      (s) => s.value == status.toLowerCase(),
      orElse: () => StudentStatus.active,
    );
  }
}

/// API constants
class ApiConstants {
  ApiConstants._();

  static const String webBaseUrl = String.fromEnvironment(
    'BHEDU_WEB_URL',
    defaultValue: 'https://bhedu.vercel.app',
  );
  static const int pageSize = 25;
  static const int maxRetries = 3;
  static const Duration timeout = Duration(seconds: 30);
}

/// Storage keys
class StorageKeys {
  StorageKeys._();
  
  static const String authToken = 'auth_token';
  static const String refreshToken = 'refresh_token';
  static const String userProfile = 'user_profile';
  static const String themeMode = 'theme_mode';
  static const String locale = 'locale';
}
