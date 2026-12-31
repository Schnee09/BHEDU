/// Tutoring Management Screen (Quản lý Học kèm 1-1)
/// Backed by Web API: GET /api/tutor/students & PATCH /api/tutor/sessions/[slotId]
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class TutoringScreen extends ConsumerStatefulWidget {
  const TutoringScreen({super.key});

  @override
  ConsumerState<TutoringScreen> createState() => _TutoringScreenState();
}

class _TutoringScreenState extends ConsumerState<TutoringScreen> {
  static const _dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  int _weekOffset = 0;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _students = [];

  DateTime get _weekMonday {
    final now = DateTime.now();
    final monday = DateTime(now.year, now.month, now.day).subtract(Duration(days: now.weekday - 1));
    return monday.add(Duration(days: _weekOffset * 7));
  }

  String get _weekStartDate => DateFormat('yyyy-MM-dd').format(_weekMonday);

  String get _weekRangeLabel {
    final start = DateFormat('dd/MM').format(_weekMonday);
    final end = DateFormat('dd/MM/yyyy').format(_weekMonday.add(const Duration(days: 6)));
    return '$start - $end';
  }

  @override
  void initState() {
    super.initState();
    _loadStudents();
  }

  Future<void> _loadStudents() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/tutor/students',
        queryParameters: {'week_start_date': _weekStartDate},
      );
      final raw = res['data'] ?? [];
      final list = (raw is List ? raw : const [])
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _students = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  (String, Color) _statusMeta(String status) {
    switch (status) {
      case 'completed':
        return ('Hoàn thành', AppColors.success);
      case 'cancelled':
        return ('Hủy ca', AppColors.error);
      case 'makeup':
        return ('Học bù', AppColors.info);
      default:
        return ('Đã xếp', AppColors.textMuted);
    }
  }

  Future<void> _openCheckInSheet({
    required String studentName,
    required Map<String, dynamic> slot,
  }) async {
    final slotId = (slot['id'] as String?) ?? '';
    if (slotId.isEmpty) return;

    final start = (slot['start_time'] ?? '').toString();
    final end = (slot['end_time'] ?? '').toString();
    final shortStart = start.length >= 5 ? start.substring(0, 5) : start;
    final shortEnd = end.length >= 5 ? end.substring(0, 5) : end;
    final dow = (slot['day_of_week'] as num?)?.toInt() ?? -1;
    final dayLabel = (dow >= 0 && dow <= 6) ? _dayLabels[dow] : '';
    final subject = (slot['subject_name'] ?? '').toString();

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (_) => _TutorSessionSheet(
        slotId: slotId,
        weekStartDate: _weekStartDate,
        studentName: studentName,
        slotSummary: [
          if (dayLabel.isNotEmpty) dayLabel,
          '$shortStart - $shortEnd',
          if (subject.isNotEmpty) subject,
        ].join(' • '),
        initialStatus: (slot['session_status'] as String?) ?? 'scheduled',
        initialFeedback: (slot['session_feedback'] as String?) ?? '',
      ),
    );
    if (saved == true) {
      _loadStudents();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Học kèm 1-1'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadStudents),
        ],
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            color: context.surfaceCard,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(
                  icon: const Icon(Icons.chevron_left),
                  tooltip: 'Tuần trước',
                  onPressed: () {
                    setState(() => _weekOffset--);
                    _loadStudents();
                  },
                ),
                Column(
                  children: [
                    Text(
                      _weekRangeLabel,
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                        color: context.textPrimary,
                      ),
                    ),
                    if (_weekOffset == 0)
                      const Text(
                        'Tuần này',
                        style: TextStyle(
                          color: AppColors.primary,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                  ],
                ),
                IconButton(
                  icon: const Icon(Icons.chevron_right),
                  tooltip: 'Tuần sau',
                  onPressed: () {
                    setState(() => _weekOffset++);
                    _loadStudents();
                  },
                ),
              ],
            ),
          ),
          Divider(height: 1, color: context.borderSubtle),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : RefreshIndicator(
                    onRefresh: _loadStudents,
                    child: ListView(
                      padding: const EdgeInsets.all(16),
                      children: [
                        if (_error != null)
                          AppCard(
                            padding: const EdgeInsets.all(14),
                            child: Text(
                              _error!,
                              style: const TextStyle(color: AppColors.error),
                            ),
                          )
                        else if (_students.isEmpty)
                          const AppCard(
                            padding: EdgeInsets.all(24),
                            child: Center(
                              child: Text(
                                'Hiện chưa có học sinh học kèm nào được xếp lịch.',
                              ),
                            ),
                          )
                        else
                          ..._students.map((s) {
                            final studentId = (s['student_id'] ?? '').toString();
                            final name = (s['full_name'] ?? 'Học sinh').toString();
                            final code = (s['student_code'] ?? '').toString();
                            final sessionsToday =
                                (s['sessions_today'] as num?)?.toInt() ?? 0;
                            final sessionsTotal =
                                (s['sessions_total'] as num?)?.toInt() ?? 0;
                            final days = (s['days'] as List?)
                                    ?.map((e) => e.toString())
                                    .toList() ??
                                const <String>[];
                            final slots = (s['slots'] as List?)
                                    ?.whereType<Map<String, dynamic>>()
                                    .toList() ??
                                const <Map<String, dynamic>>[];

                            return Padding(
                              padding: const EdgeInsets.only(bottom: 12),
                              child: AppCard(
                                onTap: studentId.isNotEmpty
                                    ? () => context.push('/students/$studentId')
                                    : null,
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            name,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.bold,
                                              fontSize: 15,
                                            ),
                                          ),
                                        ),
                                        if (sessionsToday > 0)
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 8,
                                              vertical: 3,
                                            ),
                                            decoration: BoxDecoration(
                                              color: AppColors.primary.withAlpha(30),
                                              borderRadius: BorderRadius.circular(10),
                                            ),
                                            child: const Text(
                                              'Hôm nay',
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.bold,
                                                color: AppColors.primary,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                    if (code.isNotEmpty)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 2),
                                        child: Text(
                                          code,
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: context.textSecondary,
                                          ),
                                        ),
                                      ),
                                    if (days.isNotEmpty) ...[
                                      const SizedBox(height: 8),
                                      Wrap(
                                        spacing: 6,
                                        runSpacing: 4,
                                        children: [
                                          ...days.map(
                                            (day) => Container(
                                              padding: const EdgeInsets.symmetric(
                                                horizontal: 8,
                                                vertical: 3,
                                              ),
                                              decoration: BoxDecoration(
                                                color: AppColors.primary.withAlpha(22),
                                                borderRadius: BorderRadius.circular(8),
                                              ),
                                              child: Text(
                                                day,
                                                style: const TextStyle(
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.bold,
                                                  color: AppColors.primary,
                                                ),
                                              ),
                                            ),
                                          ),
                                          Padding(
                                            padding: const EdgeInsets.only(left: 4, top: 3),
                                            child: Text(
                                              '$sessionsTotal buổi/tuần',
                                              style: TextStyle(
                                                fontSize: 11,
                                                fontWeight: FontWeight.w600,
                                                color: context.textSecondary,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                    if (slots.isNotEmpty) ...[
                                      const SizedBox(height: 10),
                                      const Divider(height: 1),
                                      ...slots.map((slot) {
                                        final slotId = (slot['id'] ?? '').toString();
                                        final dow = (slot['day_of_week'] as num?)?.toInt() ?? -1;
                                        final dayLabel = (dow >= 0 && dow <= 6) ? _dayLabels[dow] : '';
                                        final start = (slot['start_time'] ?? '').toString();
                                        final end = (slot['end_time'] ?? '').toString();
                                        final subject = (slot['subject_name'] ?? '').toString();
                                        final room = (slot['room'] ?? '').toString();
                                        final shortStart = start.length >= 5 ? start.substring(0, 5) : start;
                                        final shortEnd = end.length >= 5 ? end.substring(0, 5) : end;
                                        final status = (slot['session_status'] as String?) ?? 'scheduled';
                                        final feedback = (slot['session_feedback'] as String?) ?? '';
                                        final meta = _statusMeta(status);

                                        return Padding(
                                          padding: const EdgeInsets.only(top: 10),
                                          child: Container(
                                            padding: const EdgeInsets.all(10),
                                            decoration: BoxDecoration(
                                              color: context.scaffoldBg,
                                              borderRadius: BorderRadius.circular(10),
                                              border: Border.all(color: context.borderSubtle),
                                            ),
                                            child: Column(
                                              crossAxisAlignment: CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        [
                                                          if (dayLabel.isNotEmpty) dayLabel,
                                                          '$shortStart - $shortEnd',
                                                          if (subject.isNotEmpty) subject,
                                                          if (room.isNotEmpty) room,
                                                        ].join(' • '),
                                                        style: TextStyle(
                                                          fontSize: 12,
                                                          fontWeight: FontWeight.w600,
                                                          color: context.textPrimary,
                                                        ),
                                                      ),
                                                    ),
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(
                                                        horizontal: 8,
                                                        vertical: 2,
                                                      ),
                                                      decoration: BoxDecoration(
                                                        color: meta.$2.withAlpha(26),
                                                        borderRadius: BorderRadius.circular(10),
                                                      ),
                                                      child: Text(
                                                        meta.$1,
                                                        style: TextStyle(
                                                          fontSize: 11,
                                                          fontWeight: FontWeight.bold,
                                                          color: meta.$2,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                                if (feedback.isNotEmpty) ...[
                                                  const SizedBox(height: 4),
                                                  Text(
                                                    'Nhận xét: $feedback',
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      color: context.textSecondary,
                                                      fontStyle: FontStyle.italic,
                                                    ),
                                                  ),
                                                ],
                                                if (slotId.isNotEmpty) ...[
                                                  const SizedBox(height: 6),
                                                  Align(
                                                    alignment: Alignment.centerRight,
                                                    child: TextButton.icon(
                                                      style: TextButton.styleFrom(
                                                        padding: const EdgeInsets.symmetric(
                                                          horizontal: 10,
                                                          vertical: 4,
                                                        ),
                                                        minimumSize: Size.zero,
                                                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                                      ),
                                                      onPressed: () => _openCheckInSheet(
                                                        studentName: name,
                                                        slot: slot,
                                                      ),
                                                      icon: const Icon(Icons.fact_check_outlined, size: 16),
                                                      label: const Text('Chấm buổi / Nhận xét'),
                                                    ),
                                                  ),
                                                ],
                                              ],
                                            ),
                                          ),
                                        );
                                      }),
                                    ],
                                  ],
                                ),
                              ),
                            );
                          }),
                      ],
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _TutorSessionSheet extends ConsumerStatefulWidget {
  final String slotId;
  final String weekStartDate;
  final String studentName;
  final String slotSummary;
  final String initialStatus;
  final String initialFeedback;

  const _TutorSessionSheet({
    required this.slotId,
    required this.weekStartDate,
    required this.studentName,
    required this.slotSummary,
    required this.initialStatus,
    required this.initialFeedback,
  });

  @override
  ConsumerState<_TutorSessionSheet> createState() => _TutorSessionSheetState();
}

class _TutorSessionSheetState extends ConsumerState<_TutorSessionSheet> {
  late String _status;
  late final TextEditingController _feedbackCtrl;
  bool _notifyParent = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _status = widget.initialStatus;
    _feedbackCtrl = TextEditingController(text: widget.initialFeedback);
    _notifyParent = widget.initialStatus == 'completed' || widget.initialFeedback.isNotEmpty;
  }

  @override
  void dispose() {
    _feedbackCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _saving = true);
    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/tutor/sessions/${widget.slotId}',
        body: {
          'status': _status,
          'feedback': _feedbackCtrl.text.trim(),
          'week_start_date': widget.weekStartDate,
          'notify_parent': _notifyParent,
        },
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _notifyParent
                ? 'Đã lưu buổi học kèm và gửi thông báo tới phụ huynh!'
                : 'Đã cập nhật trạng thái buổi học kèm!',
          ),
          backgroundColor: AppColors.success,
        ),
      );
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Chấm buổi học kèm • ${widget.studentName}',
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                      ),
                      if (widget.slotSummary.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Text(
                            widget.slotSummary,
                            style: TextStyle(fontSize: 12, color: context.textSecondary),
                          ),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context, false),
                ),
              ],
            ),
            const SizedBox(height: 14),
            Text(
              'Trạng thái buổi học',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: context.textPrimary,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: const [
                ('completed', 'Hoàn thành'),
                ('cancelled', 'Hủy ca'),
                ('makeup', 'Học bù'),
                ('scheduled', 'Đã xếp'),
              ].map((entry) {
                return ChoiceChip(
                  label: Text(entry.$2),
                  selected: _status == entry.$1,
                  onSelected: (_) {
                    setState(() {
                      _status = entry.$1;
                      if (entry.$1 == 'completed') _notifyParent = true;
                    });
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _feedbackCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Nhận xét buổi học kèm / tiến độ học sinh',
                hintText: 'VD: Hoàn thành bài tập hàm số, cần luyện thêm đồ thị...',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text(
                'Gửi thông báo nhận xét cho phụ huynh & học sinh',
                style: TextStyle(fontSize: 13),
              ),
              value: _notifyParent,
              onChanged: (v) => setState(() => _notifyParent = v),
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _saving ? null : _submit,
                icon: _saving
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.check_circle_outline),
                label: const Text('Lưu buổi học kèm'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
