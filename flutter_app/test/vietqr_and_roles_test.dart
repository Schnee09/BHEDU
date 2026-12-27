import 'package:bh_edu/config/theme.dart';
import 'package:bh_edu/core/constants/app_constants.dart';
import 'package:bh_edu/core/providers/customization_provider.dart';
import 'package:bh_edu/core/services/app_update_service.dart';
import 'package:bh_edu/core/services/web_api_client.dart';
import 'package:bh_edu/core/utils/vietqr.dart';
import 'package:bh_edu/data/models/finance_models.dart';
import 'package:bh_edu/data/models/profile_model.dart';
import 'package:bh_edu/data/repositories/dashboard_repository.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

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
    test('defaults to warm light theme and supports dark theme', () {
      const defaults = CustomizationState();
      expect(defaults.themeMode, ThemeMode.light);

      final light = AppTheme.dynamicLightTheme(defaults);
      final dark = AppTheme.dynamicDarkTheme(defaults.copyWith(themeMode: ThemeMode.dark));
      expect(light.brightness, Brightness.light);
      expect(dark.brightness, Brightness.dark);
      expect(light.scaffoldBackgroundColor, const Color(0xFFFAF9F6));
    });
  });
}
