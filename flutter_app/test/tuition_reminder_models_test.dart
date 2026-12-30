import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/data/models/tuition_reminder_models.dart';

void main() {
  group('TuitionReminder models & helpers', () {
    test('TuitionReminderConfigModel defaults to 15:00 daily for parents_only', () {
      final cfg = TuitionReminderConfigModel.fromJson({});
      expect(cfg.enabled, isTrue);
      expect(cfg.sendHour, 15);
      expect(cfg.scheduleMode, 'daily');
      expect(cfg.audience, 'parents_only');
      expect(cfg.invoiceScope, 'due_soon_and_overdue');
      expect(cfg.daysBeforeDue, 3);
      expect(cfg.cooldownDays, 7);
    });

    test('TuitionReminderConfigModel toUpdateJson round-trips editable fields', () {
      final cfg = TuitionReminderConfigModel.fromJson({
        'enabled': true,
        'send_hour': 16,
        'schedule_mode': 'weekly',
        'days_of_week': [5, 1],
        'days_of_month': [10, 5],
        'audience': 'parents_fallback_student',
        'invoice_scope': 'overdue_only',
        'days_before_due': 5,
        'cooldown_days': 14,
        'excluded_student_ids': ['stu-1', 'stu-1'],
      });
      expect(cfg.daysOfWeek, [1, 5]);
      expect(cfg.daysOfMonth, [5, 10]);
      expect(cfg.excludedStudentIds, ['stu-1']);

      final json = cfg.toUpdateJson();
      expect(json['send_hour'], 16);
      expect(json['audience'], 'parents_fallback_student');
      expect(json['invoice_scope'], 'overdue_only');
      expect(json.containsKey('last_auto_run_date'), isFalse);
    });

    test('calculatePlannedNotifications respects audience and selected students', () {
      const students = [
        ReminderStudentSummaryModel(
          studentId: 's1',
          studentName: 'Minh Anh',
          invoiceCount: 1,
          totalRemaining: 500000,
          approvedParentCount: 2,
        ),
        ReminderStudentSummaryModel(
          studentId: 's2',
          studentName: 'Gia Bảo',
          invoiceCount: 1,
          totalRemaining: 400000,
          approvedParentCount: 0,
        ),
      ];

      expect(
        calculatePlannedNotifications(students, {'s1', 's2'}, 'parents_only'),
        2,
      );
      expect(
        calculatePlannedNotifications(
          students,
          {'s1', 's2'},
          'parents_fallback_student',
        ),
        3,
      );
      expect(
        calculatePlannedNotifications(
          students,
          {'s1', 's2'},
          'parents_and_students',
        ),
        4,
      );
      expect(
        calculatePlannedNotifications(students, {'s2'}, 'parents_only'),
        0,
      );
    });
  });
}
