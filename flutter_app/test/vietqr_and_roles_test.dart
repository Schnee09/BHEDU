import 'package:bh_edu/config/theme.dart';
import 'package:bh_edu/core/constants/app_constants.dart';
import 'package:bh_edu/core/providers/customization_provider.dart';
import 'package:bh_edu/core/services/app_update_service.dart';
import 'package:bh_edu/core/services/cache_service.dart';
import 'package:bh_edu/core/services/web_api_client.dart';
import 'package:bh_edu/core/utils/vietqr.dart';
import 'package:bh_edu/data/models/attendance_model.dart';
import 'package:bh_edu/data/models/class_model.dart';
import 'package:bh_edu/data/models/finance_models.dart';
import 'package:bh_edu/data/models/grade_model.dart';
import 'package:bh_edu/data/models/profile_model.dart';
import 'package:bh_edu/data/repositories/dashboard_repository.dart';
import 'package:bh_edu/shared/providers/auth_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('UserRole', () {
    test('parses all 8 BH-EDU roles accurately', () {
      expect(UserRole.fromString('super_admin'), UserRole.superAdmin);
      expect(UserRole.fromString('owner'), UserRole.owner);
      expect(UserRole.fromString('admin'), UserRole.admin);
      expect(UserRole.fromString('staff'), UserRole.staff);
      expect(UserRole.fromString('teacher'), UserRole.teacher);
      expect(UserRole.fromString('tutor'), UserRole.tutor);
      expect(UserRole.fromString('parent'), UserRole.parent);
      expect(UserRole.fromString('student'), UserRole.student);

      expect(UserRole.owner.isManagement, isTrue);
      expect(UserRole.parent.isManagement, isFalse);
      expect(UserRole.tutor.isTeaching, isTrue);
    });
  });

  group('VietQR payload generator', () {
    test('resolves common Vietnamese bank names to 6-digit BINs', () {
      expect(resolveBankBin('Vietcombank'), '970436');
      expect(resolveBankBin('MB Bank'), '970422');
      expect(resolveBankBin('970407'), '970407');
      expect(resolveBankBin('Unknown Bank'), isNull);
    });

    test('builds valid EMVCo / NAPAS 247 dynamic QR payload with CRC16', () {
      final memo = buildTuitionTransferMemo(
        invoiceNumber: 'HP-202612-001',
        studentCode: 'HS20260124',
        studentName: 'Nguyễn Minh Anh',
      );
      expect(memo, contains('HP HP-202612-001 HS20260124'));
      expect(memo.contains('ễ'), isFalse);

      final payload = buildVietQrPayload(
        bankNameOrBin: 'Vietcombank',
        accountNumber: '0123456789',
        amount: 1400000,
        description: memo,
      );

      expect(payload, isNotNull);
      expect(payload!.startsWith('000201010212'), isTrue);
      expect(payload, contains('A000000727'));
      expect(payload, contains('970436'));
      expect(payload, contains('5303704'));
      expect(payload, contains('54071400000'));
      expect(payload, contains('5802VN'));

      final bodyWithoutCrc = payload.substring(0, payload.length - 4);
      final crc = payload.substring(payload.length - 4);
      expect(crc, computeCrc16Ccitt(bodyWithoutCrc));
    });
  });

  group('InvoiceModel', () {
    test('extracts class name and marks cancelled/paid invoices as non-payable', () {
      final pending = InvoiceModel.fromJson({
        'id': 'inv-1',
        'invoice_number': 'HP-202612-01',
        'student_id': 'stu-1',
        'class_id': 'cls-1',
        'classes': {'name': '9T1'},
        'issue_date': '2026-12-01',
        'due_date': '2026-12-10',
        'total_amount': 1400000,
        'paid_amount': 400000,
        'status': 'partial',
      });

      expect(pending.className, '9T1');
      expect(pending.remainingAmount, 1000000);
      expect(pending.isPayable, isTrue);

      final cancelled = InvoiceModel.fromJson({
        'id': 'inv-2',
        'invoice_number': 'HP-202612-02',
        'student_id': 'stu-1',
        'issue_date': '2026-12-01',
        'due_date': '2026-12-10',
        'total_amount': 1400000,
        'paid_amount': 0,
        'status': 'cancelled',
      });

      expect(cancelled.isPayable, isFalse);
    });
  });

  group('AppUpdateService version comparison', () {
    test('detects newer semver tags including app-v prefix', () {
      expect(isNewerVersion('app-v1.0.1', '1.0.0'), isTrue);
      expect(isNewerVersion('v1.1.0', '1.0.9'), isTrue);
      expect(isNewerVersion('app-v1.0.0', '1.0.0'), isFalse);
      expect(isNewerVersion('v0.9.9', '1.0.0'), isFalse);
    });
  });

  group('WebApiClient', () {
    test('builds normalized URIs with query parameters', () {
      const client = WebApiClient(baseUrl: 'https://bhedu.vercel.app/');
      final uri = client.buildUri('/api/admin/reception/students', {'q': 'Minh Anh'});
      expect(uri.toString(), 'https://bhedu.vercel.app/api/admin/reception/students?q=Minh+Anh');
    });
  });

  group('ProfileModel & DashboardStats', () {
    test('parses active_classes and role helpers from Web API JSON', () {
      final profile = ProfileModel.fromJson({
        'id': 'stu-1',
        'full_name': 'Nguyễn Minh Anh',
        'email': 'hs@student.bhedu.vn',
        'role': 'student',
        'status': 'active',
        'grade_level': 'Lớp 9',
        'active_classes': ['9T1', '9E2'],
      });
      expect(profile.activeClasses, ['9T1', '9E2']);
      expect(profile.gradeLevel, 'Lớp 9');
      expect(profile.isStudent, isTrue);
      expect(profile.isManagement, isFalse);

      final stats = DashboardStats.fromApiJson({
        'totalStudents': 467,
        'totalTeachers': 14,
        'totalClasses': 58,
        'attendanceRate': 96.4,
        'averageGPA': 8.2,
        'attendanceToday': 120,
      });
      expect(stats.totalStudents, 467);
      expect(stats.totalClasses, 58);
      expect(stats.averageGrade, 8.2);
    });
  });

  group('Adaptive Light / Dark themes', () {
    test('defaults to warm light theme using bundled BeVietnamPro font', () {
      const defaults = CustomizationState();
      expect(defaults.themeMode, ThemeMode.light);

      final light = AppTheme.dynamicLightTheme(defaults);
      final dark = AppTheme.dynamicDarkTheme(defaults.copyWith(themeMode: ThemeMode.dark));
      expect(light.brightness, Brightness.light);
      expect(dark.brightness, Brightness.dark);
      expect(light.scaffoldBackgroundColor, const Color(0xFFFAF9F6));
      expect(light.textTheme.bodyMedium?.fontFamily, 'BeVietnamPro');
      expect(dark.textTheme.bodyMedium?.fontFamily, 'BeVietnamPro');
    });
  });

  group('resolveAuthRedirect', () {
    test('routes loading states to /splash without login flash', () {
      expect(
        resolveAuthRedirect(isLoading: true, isLoggedIn: false, location: '/dashboard'),
        '/splash',
      );
      expect(
        resolveAuthRedirect(isLoading: true, isLoggedIn: false, location: '/splash'),
        isNull,
      );
    });

    test('protects private routes and allows forgot-password when logged out', () {
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: false, location: '/dashboard'),
        '/login',
      );
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: false, location: '/forgot-password'),
        isNull,
      );
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: false, location: '/login'),
        isNull,
      );
    });

    test('redirects logged-in user from /splash or /login to /dashboard', () {
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: true, location: '/splash'),
        '/dashboard',
      );
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: true, location: '/login'),
        '/dashboard',
      );
      expect(
        resolveAuthRedirect(isLoading: false, isLoggedIn: true, location: '/attendance'),
        isNull,
      );
    });
  });

  group('Web API model parsers', () {
    test('ClassModel parses Web API subject, room, teacher, and student_count', () {
      final cls = ClassModel.fromJson({
        'id': 'cls-1',
        'name': '9T1',
        'subject': {'id': 'sub-1', 'name': 'Toán', 'code': 'TOAN'},
        'teacher': {'full_name': 'Nguyễn Văn A'},
        'room': 'A101',
        'student_count': 24,
      });
      expect(cls.subjectName, 'Toán');
      expect(cls.subjectCode, 'TOAN');
      expect(cls.teacherName, 'Nguyễn Văn A');
      expect(cls.roomName, 'A101');
      expect(cls.enrolledCount, 24);
    });

    test('AttendanceModel parses remarks, student, and class from Web API', () {
      final att = AttendanceModel.fromJson({
        'id': 'att-1',
        'student_id': 'stu-1',
        'class_id': 'cls-1',
        'date': '2026-12-27',
        'status': 'excused',
        'remarks': 'Nghỉ ốm có phép',
        'student': {'full_name': 'Trần Minh Anh'},
        'class': {'name': '9T1'},
      });
      expect(att.status, AttendanceStatus.excused);
      expect(att.notes, 'Nghỉ ốm có phép');
      expect(att.studentName, 'Trần Minh Anh');
      expect(att.className, '9T1');
    });

    test('GradeModel normalizes component_type aliases and feedback', () {
      final g15 = GradeModel.fromJson({
        'id': 'g-1',
        'student_id': 'stu-1',
        'component_type': 'fifteen_min',
        'score': 8.5,
        'feedback': 'Làm bài tốt',
        'subject': {'name': 'Văn', 'code': 'VAN'},
      });
      final g1p = GradeModel.fromJson({
        'id': 'g-2',
        'student_id': 'stu-1',
        'component_type': 'one_period',
        'score': 7.5,
      });
      final gMid = GradeModel.fromJson({
        'id': 'g-3',
        'student_id': 'stu-1',
        'component_type': 'midterm',
        'score': 9.0,
      });
      expect(g15.category, GradeCategory.quiz15);
      expect(g15.notes, 'Làm bài tốt');
      expect(g15.subjectName, 'Văn');
      expect(g15.subjectCode, 'VAN');
      expect(g1p.category, GradeCategory.oneperiod);
      expect(gMid.category, GradeCategory.midterm);
    });

    test('InvoiceModel parses Web API items without classes join', () {
      final inv = InvoiceModel.fromJson({
        'id': 'inv-web-1',
        'invoice_number': 'HP-202612-99',
        'issue_date': '2026-12-01',
        'due_date': '2026-12-15',
        'total_amount': 1200000,
        'paid_amount': 0,
        'status': 'pending',
        'items': [
          {'id': 'item-1', 'description': 'Học phí tháng 12', 'amount': 1200000},
        ],
      });
      expect(inv.className, isNull);
      expect(inv.items, isNotNull);
      expect(inv.items!.length, 1);
      expect(inv.items!.first.totalPrice, 1200000);
      expect(inv.items!.first.invoiceId, '');
    });

    test('ClassModel parses _count.enrollments fallback accurately', () {
      final cls = ClassModel.fromJson({
        'id': 'cls-count-1',
        'name': '10T1',
        '_count': {'enrollments': 18},
      });
      expect(cls.enrolledCount, 18);
    });

    test('ClassModel toJson -> fromJson round-trip preserves offline cache fields', () {
      const original = ClassModel(
        id: 'cls-rt-1',
        name: '9T2',
        teacherName: 'Nguyễn Thị B',
        subjectId: 'sub-1',
        subjectName: 'Toán',
        subjectCode: 'TOAN',
        roomName: 'P203',
        schedule: 'T2, T4 18:00',
        enrolledCount: 22,
      );
      final restored = ClassModel.fromJson(original.toJson());
      expect(restored.id, original.id);
      expect(restored.name, original.name);
      expect(restored.teacherName, original.teacherName);
      expect(restored.subjectName, original.subjectName);
      expect(restored.subjectCode, original.subjectCode);
      expect(restored.roomName, original.roomName);
      expect(restored.schedule, original.schedule);
      expect(restored.enrolledCount, original.enrolledCount);
    });
  });

  group('CacheService offline storage', () {
    test('saves and restores cached lists for classes and timetable', () async {
      SharedPreferences.setMockInitialValues({});
      await CacheService.init();

      await CacheService.saveList(CacheKeys.classes, [
        {'id': 'c1', 'name': '9T1', 'enrolled_count': 20},
      ]);
      await CacheService.saveList('${CacheKeys.timetable}_2026-12-21_my', [
        {'day_of_week': 0, 'start_time': '18:00:00', 'room': 'A101'},
      ]);
      await CacheService.updateLastSync();

      final cachedClasses = CacheService.getList(CacheKeys.classes);
      final cachedSlots = CacheService.getList('${CacheKeys.timetable}_2026-12-21_my');
      expect(cachedClasses, isNotNull);
      expect(cachedClasses!.first['name'], '9T1');
      expect(cachedSlots, isNotNull);
      expect(cachedSlots!.first['room'], 'A101');
      expect(CacheService.isCacheValid(), isTrue);
    });
  });
}
