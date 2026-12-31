/// Quick Leave-Absence Bottom Sheet (Xin nghỉ học 1 chạm)
/// Pre-fills child, class, and date and calls POST /api/requests.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

Future<bool?> showQuickLeaveSheet(
  BuildContext context,
  WidgetRef ref, {
  required String studentId,
  String? studentName,
  String? classId,
  String? className,
  DateTime? initialDate,
  String? slotSummary,
}) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.surfaceCard,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => _QuickLeaveSheet(
      studentId: studentId,
      studentName: studentName,
      classId: classId,
      className: className,
      initialDate: initialDate ?? DateTime.now(),
      slotSummary: slotSummary,
    ),
  );
}

class _QuickLeaveSheet extends ConsumerStatefulWidget {
  final String studentId;
  final String? studentName;
  final String? classId;
  final String? className;
  final DateTime initialDate;
  final String? slotSummary;

  const _QuickLeaveSheet({
    required this.studentId,
    this.studentName,
    this.classId,
    this.className,
    required this.initialDate,
    this.slotSummary,
  });

  @override
  ConsumerState<_QuickLeaveSheet> createState() => _QuickLeaveSheetState();
}

class _QuickLeaveSheetState extends ConsumerState<_QuickLeaveSheet> {
  static const _quickReasons = [
    'Bị ốm / Sốt',
    'Bận việc gia đình',
    'Trùng lịch thi ở trường',
    'Lý do cá nhân',
  ];

  late DateTime _selectedDate;
  final _reasonCtrl = TextEditingController();
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _selectedDate = widget.initialDate;
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final reason = _reasonCtrl.text.trim();
    if (reason.length < 5) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Vui lòng nhập hoặc chọn lý do tối thiểu 5 ký tự'),
        ),
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final body = <String, dynamic>{
        'student_id': widget.studentId,
        'request_type': 'leave_absence',
        'request_date': DateFormat('yyyy-MM-dd').format(_selectedDate),
        if (widget.classId != null && widget.classId!.isNotEmpty)
          'class_id': widget.classId,
        'reason': reason,
      };
      await ref.read(webApiClientProvider).postJson('/api/requests', body: body);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Đã gửi đơn xin nghỉ phép tới giáo viên!'),
          backgroundColor: AppColors.success,
        ),
      );
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Lỗi gửi đơn xin nghỉ: $e'),
          backgroundColor: AppColors.error,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    final subtitleParts = [
      if (widget.studentName != null && widget.studentName!.isNotEmpty)
        widget.studentName!,
      if (widget.className != null && widget.className!.isNotEmpty)
        'Lớp ${widget.className!}',
      if (widget.slotSummary != null && widget.slotSummary!.isNotEmpty)
        widget.slotSummary!,
    ];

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
                      const Text(
                        'Xin nghỉ học nhanh',
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                      ),
                      if (subtitleParts.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Text(
                            subtitleParts.join(' • '),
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
            OutlinedButton.icon(
              onPressed: () async {
                final picked = await showDatePicker(
                  context: context,
                  initialDate: _selectedDate,
                  firstDate: DateTime.now().subtract(const Duration(days: 7)),
                  lastDate: DateTime.now().add(const Duration(days: 180)),
                );
                if (picked != null) {
                  setState(() => _selectedDate = picked);
                }
              },
              icon: const Icon(Icons.calendar_today, size: 16),
              label: Text(
                'Ngày xin nghỉ: ${DateFormat('dd/MM/yyyy').format(_selectedDate)}',
              ),
            ),
            const SizedBox(height: 14),
            Text(
              'Chọn nhanh lý do',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: context.textSecondary,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: _quickReasons
                  .map(
                    (reason) => ActionChip(
                      label: Text(reason, style: const TextStyle(fontSize: 12)),
                      onPressed: () => setState(() => _reasonCtrl.text = reason),
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _reasonCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Lý do xin nghỉ *',
                hintText: 'Nhập tối thiểu 5 ký tự...',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton.icon(
                onPressed: _submitting ? null : _submit,
                icon: _submitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(Icons.send_outlined, size: 18),
                label: const Text('Gửi đơn xin nghỉ'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
