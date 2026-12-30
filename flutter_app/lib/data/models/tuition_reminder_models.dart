/// Models & helpers for customizable tuition reminders (synced with Web API).
library;

class ExcludedStudentItem {
  final String id;
  final String fullName;
  final String? studentCode;

  const ExcludedStudentItem({
    required this.id,
    required this.fullName,
    this.studentCode,
  });

  factory ExcludedStudentItem.fromJson(Map<String, dynamic> json) {
    return ExcludedStudentItem(
      id: (json['id'] ?? '').toString(),
      fullName: (json['full_name'] ?? 'Học sinh').toString(),
      studentCode: json['student_code']?.toString(),
    );
  }
}

class TuitionReminderConfigModel {
  final bool enabled;
  final int sendHour;
  final String scheduleMode;
  final List<int> daysOfWeek;
  final List<int> daysOfMonth;
  final String audience;
  final String invoiceScope;
  final int daysBeforeDue;
  final int cooldownDays;
  final List<String> excludedStudentIds;
  final String? lastAutoRunDate;
  final String? lastAutoRunAt;
  final int lastAutoSentCount;

  const TuitionReminderConfigModel({
    this.enabled = true,
    this.sendHour = 15,
    this.scheduleMode = 'daily',
    this.daysOfWeek = const [1, 3, 5],
    this.daysOfMonth = const [5, 10, 15],
    this.audience = 'parents_only',
    this.invoiceScope = 'due_soon_and_overdue',
    this.daysBeforeDue = 3,
    this.cooldownDays = 7,
    this.excludedStudentIds = const [],
    this.lastAutoRunDate,
    this.lastAutoRunAt,
    this.lastAutoSentCount = 0,
  });

  factory TuitionReminderConfigModel.fromJson(Map<String, dynamic> json) {
    List<int> parseIntList(dynamic raw, List<int> fallback) {
      if (raw is! List) return fallback;
      final parsed = raw
          .map((e) => e is num ? e.toInt() : int.tryParse(e.toString()))
          .whereType<int>()
          .toList()
        ..sort();
      return parsed.isEmpty ? fallback : parsed;
    }

    final rawHour = json['send_hour'];
    final sendHour = rawHour is num ? rawHour.toInt().clamp(0, 23) : 15;
    final rawDaysBefore = json['days_before_due'];
    final daysBeforeDue =
        rawDaysBefore is num ? rawDaysBefore.toInt().clamp(0, 30) : 3;
    final rawCooldown = json['cooldown_days'];
    final cooldownDays =
        rawCooldown is num ? rawCooldown.toInt().clamp(1, 30) : 7;

    return TuitionReminderConfigModel(
      enabled: json['enabled'] is bool ? json['enabled'] as bool : true,
      sendHour: sendHour,
      scheduleMode: (json['schedule_mode'] ?? 'daily').toString(),
      daysOfWeek: parseIntList(json['days_of_week'], const [1, 3, 5]),
      daysOfMonth: parseIntList(json['days_of_month'], const [5, 10, 15]),
      audience: (json['audience'] ?? 'parents_only').toString(),
      invoiceScope: (json['invoice_scope'] ?? 'due_soon_and_overdue').toString(),
      daysBeforeDue: daysBeforeDue,
      cooldownDays: cooldownDays,
      excludedStudentIds: (json['excluded_student_ids'] as List? ?? const [])
          .map((e) => e.toString())
          .where((e) => e.isNotEmpty)
          .toSet()
          .toList(),
      lastAutoRunDate: json['last_auto_run_date']?.toString(),
      lastAutoRunAt: json['last_auto_run_at']?.toString(),
      lastAutoSentCount:
          (json['last_auto_sent_count'] as num?)?.toInt() ?? 0,
    );
  }

  Map<String, dynamic> toUpdateJson() => {
        'enabled': enabled,
        'send_hour': sendHour,
        'schedule_mode': scheduleMode,
        'days_of_week': daysOfWeek,
        'days_of_month': daysOfMonth,
        'audience': audience,
        'invoice_scope': invoiceScope,
        'days_before_due': daysBeforeDue,
        'cooldown_days': cooldownDays,
        'excluded_student_ids': excludedStudentIds,
      };
}

class ReminderStudentSummaryModel {
  final String studentId;
  final String studentName;
  final String? studentCode;
  final int invoiceCount;
  final double totalRemaining;
  final List<String> classNames;
  final int approvedParentCount;
  final bool isExcluded;
  final bool isOverdue;

  const ReminderStudentSummaryModel({
    required this.studentId,
    required this.studentName,
    this.studentCode,
    required this.invoiceCount,
    required this.totalRemaining,
    this.classNames = const [],
    this.approvedParentCount = 0,
    this.isExcluded = false,
    this.isOverdue = false,
  });

  factory ReminderStudentSummaryModel.fromJson(Map<String, dynamic> json) {
    return ReminderStudentSummaryModel(
      studentId: (json['student_id'] ?? '').toString(),
      studentName: (json['student_name'] ?? 'Học sinh').toString(),
      studentCode: json['student_code']?.toString(),
      invoiceCount: (json['invoice_count'] as num?)?.toInt() ?? 0,
      totalRemaining: (json['total_remaining'] as num?)?.toDouble() ?? 0,
      classNames: (json['class_names'] as List? ?? const [])
          .map((e) => e.toString())
          .toList(),
      approvedParentCount:
          (json['approved_parent_count'] as num?)?.toInt() ?? 0,
      isExcluded: json['is_excluded'] == true,
      isOverdue: json['is_overdue'] == true,
    );
  }
}

/// Calculates total notifications that will be dispatched for selected students
/// based on the chosen audience mode.
int calculatePlannedNotifications(
  List<ReminderStudentSummaryModel> students,
  Set<String> selectedIds,
  String audience,
) {
  var total = 0;
  for (final s in students) {
    if (!selectedIds.contains(s.studentId)) continue;
    total += s.approvedParentCount;
    final notifyStudent = audience == 'parents_and_students' ||
        (audience == 'parents_fallback_student' && s.approvedParentCount == 0);
    if (notifyStudent) {
      total += 1;
    }
  }
  return total;
}
