/// Teacher / Management Post-Session Feedback Bottom Sheet
/// Calls POST /api/classes/[classId]/session-feedback to push in-app + FCM notifications.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class FeedbackStudentOption {
  final String id;
  final String fullName;
  final String? attendanceStatus;

  const FeedbackStudentOption({
    required this.id,
    required this.fullName,
    this.attendanceStatus,
  });
}

Future<bool?> showSessionFeedbackSheet(
  BuildContext context,
  WidgetRef ref, {
  required String classId,
  required String className,
  required String date,
  required List<FeedbackStudentOption> students,
}) {
  return showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: context.surfaceCard,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => _SessionFeedbackSheet(
      classId: classId,
      className: className,
      date: date,
      students: students,
    ),
  );
}

class _SessionFeedbackSheet extends ConsumerStatefulWidget {
  final String classId;
  final String className;
  final String date;
  final List<FeedbackStudentOption> students;

  const _SessionFeedbackSheet({
    required this.classId,
    required this.className,
    required this.date,
    required this.students,
  });

  @override
  ConsumerState<_SessionFeedbackSheet> createState() => _SessionFeedbackSheetState();
}

class _SessionFeedbackSheetState extends ConsumerState<_SessionFeedbackSheet> {
  static const _templates = [
    'Lớp học tập tích cực, nắm bài tốt.',
    'Cần ôn tập lại bài cũ ở nhà.',
    'Đã hoàn thành bài kiểm tra trên lớp.',
  ];

  String _scope = 'all'; // all | present | custom
  final Set<String> _selectedIds = <String>{};
  final _summaryCtrl = TextEditingController();
  final _homeworkCtrl = TextEditingController();
  bool _saveToNotes = true;
  bool _submitting = false;

  List<FeedbackStudentOption> get _presentStudents => widget.students
      .where((s) => s.attendanceStatus == 'present' || s.attendanceStatus == 'late')
      .toList();

  @override
  void dispose() {
    _summaryCtrl.dispose();
    _homeworkCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final summary = _summaryCtrl.text.trim();
    if (summary.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập nhận xét tối thiểu 3 ký tự')),
      );
      return;
    }

    List<String>? studentIds;
    if (_scope == 'present') {
      studentIds = _presentStudents.map((s) => s.id).toList();
    } else if (_scope == 'custom') {
      studentIds = _selectedIds.toList();
      if (studentIds.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Vui lòng chọn ít nhất 1 học sinh')),
        );
        return;
      }
    }

    setState(() => _submitting = true);
    try {
      final res = await ref.read(webApiClientProvider).postJson(
        '/api/classes/${widget.classId}/session-feedback',
        body: {
          'date': widget.date,
          'summary': summary,
          if (_homeworkCtrl.text.trim().isNotEmpty)
            'homework': _homeworkCtrl.text.trim(),
          if (studentIds != null) 'student_ids': studentIds,
          'save_to_notes': _saveToNotes,
        },
      );
      final data = res['data'] is Map ? res['data'] as Map : const {};
      final parentsNotified = data['parents_notified'] ?? 0;
      final studentsTargeted = data['targeted_students'] ?? 0;
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Đã gửi nhận xét tới $parentsNotified phụ huynh và $studentsTargeted học sinh!',
          ),
          backgroundColor: AppColors.success,
        ),
      );
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Lỗi gửi nhận xét: $e'),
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
    final presentCount = _presentStudents.length;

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
                        'Gửi nhận xét buổi học',
                        style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                      ),
                      Text(
                        'Lớp ${widget.className} • Ngày ${widget.date}',
                        style: TextStyle(fontSize: 12, color: context.textSecondary),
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
            const SizedBox(height: 12),
            Text(
              'Đối tượng nhận thông báo',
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
              children: [
                ChoiceChip(
                  label: Text('Cả lớp (${widget.students.length})'),
                  selected: _scope == 'all',
                  onSelected: (_) => setState(() => _scope = 'all'),
                ),
                if (presentCount > 0)
                  ChoiceChip(
                    label: Text('Chỉ HS có mặt ($presentCount)'),
                    selected: _scope == 'present',
                    onSelected: (_) => setState(() => _scope = 'present'),
                  ),
                ChoiceChip(
                  label: Text('Chọn HS (${_selectedIds.length})'),
                  selected: _scope == 'custom',
                  onSelected: (_) => setState(() => _scope = 'custom'),
                ),
              ],
            ),
            if (_scope == 'custom') ...[
              const SizedBox(height: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 140),
                child: SingleChildScrollView(
                  child: Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: widget.students.map((student) {
                      final selected = _selectedIds.contains(student.id);
                      return FilterChip(
                        label: Text(student.fullName, style: const TextStyle(fontSize: 12)),
                        selected: selected,
                        onSelected: (val) {
                          setState(() {
                            if (val) {
                              _selectedIds.add(student.id);
                            } else {
                              _selectedIds.remove(student.id);
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                ),
              ),
            ],
            const SizedBox(height: 12),
            Text(
              'Mẫu nhanh',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: context.textSecondary,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: _templates
                  .map(
                    (tpl) => ActionChip(
                      label: Text(tpl, style: const TextStyle(fontSize: 11)),
                      onPressed: () => setState(() => _summaryCtrl.text = tpl),
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _summaryCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Nhận xét buổi học *',
                hintText: 'Nhập nội dung nhận xét cho phụ huynh & học sinh...',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _homeworkCtrl,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Bài tập về nhà / Dặn dò (tùy chọn)',
                border: OutlineInputBorder(),
              ),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text(
                'Lưu vào mục Ghi chú của học sinh',
                style: TextStyle(fontSize: 13),
              ),
              value: _saveToNotes,
              onChanged: (v) => setState(() => _saveToNotes = v),
            ),
            const SizedBox(height: 8),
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
                label: const Text('Gửi tới phụ huynh'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
