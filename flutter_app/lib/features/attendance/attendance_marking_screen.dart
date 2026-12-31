/// Attendance Marking Screen - date picker, preloads existing records, 4 statuses + notes, atomic bulk save
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/providers/customization_provider.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/attendance_repository.dart';
import '../../data/repositories/students_repository.dart';
import '../../shared/widgets/glass_container.dart';
import 'session_feedback_sheet.dart';

class AttendanceEntry {
  final ProfileModel student;
  AttendanceStatus status;
  String notes;

  AttendanceEntry({
    required this.student,
    this.status = AttendanceStatus.present,
    this.notes = '',
  });
}

class AttendanceMarkingScreen extends ConsumerStatefulWidget {
  final String classId;
  final String className;

  const AttendanceMarkingScreen({
    super.key,
    required this.classId,
    required this.className,
  });

  @override
  ConsumerState<AttendanceMarkingScreen> createState() => _AttendanceMarkingScreenState();
}

class _AttendanceMarkingScreenState extends ConsumerState<AttendanceMarkingScreen> {
  DateTime _selectedDate = DateTime.now();
  List<AttendanceEntry> _entries = [];
  bool _isLoading = true;
  bool _isSaving = false;
  bool _hasExisting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  String get _dateKey => DateFormat('yyyy-MM-dd').format(_selectedDate);
  String get _dateDisplay => DateFormat('dd/MM/yyyy').format(_selectedDate);

  Future<void> _loadData() async {
    setState(() {
      _isLoading = true;
      _error = null;
    });

    try {
      final studentsRepo = StudentsRepository();
      final attendanceRepo = AttendanceRepository();

      final results = await Future.wait([
        studentsRepo.getStudentsInClass(widget.classId),
        attendanceRepo.getClassAttendance(
          classId: widget.classId,
          date: _dateKey,
        ),
      ]);
      final students = results[0] as List<ProfileModel>;
      final existing = results[1] as List<dynamic>;

      final existingByStudent = {
        for (final r in existing) r.studentId: r,
      };

      if (!mounted) return;
      setState(() {
        _hasExisting = existing.isNotEmpty;
        _entries = students.map((s) {
          final prev = existingByStudent[s.id];
          return AttendanceEntry(
            student: s,
            status: prev?.status ?? AttendanceStatus.present,
            notes: prev?.notes ?? '',
          );
        }).toList();
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _isLoading = false;
      });
    }
  }

  void _changeDate(int deltaDays) {
    setState(() => _selectedDate = _selectedDate.add(Duration(days: deltaDays)));
    _loadData();
  }

  Future<void> _pickDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime.now().subtract(const Duration(days: 365)),
      lastDate: DateTime.now().add(const Duration(days: 30)),
    );
    if (picked != null) {
      setState(() => _selectedDate = picked);
      _loadData();
    }
  }

  void _markAll(AttendanceStatus status) {
    setState(() {
      for (final e in _entries) {
        e.status = status;
      }
    });
  }

  Future<void> _editNote(AttendanceEntry entry) async {
    final controller = TextEditingController(text: entry.notes);
    final result = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Ghi chú - ${entry.student.fullName}'),
        content: TextField(
          controller: controller,
          maxLines: 3,
          decoration: const InputDecoration(
            hintText: 'Ví dụ: Phụ huynh xin phép nghỉ ốm...',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Hủy'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Lưu ghi chú'),
          ),
        ],
      ),
    );
    final nextText = controller.text.trim();
    controller.dispose();
    if (result != null) {
      setState(() => entry.notes = nextText);
    }
  }

  Future<void> _saveAttendance() async {
    if (_entries.isEmpty) return;
    setState(() => _isSaving = true);

    try {
      final repo = AttendanceRepository();
      final records = _entries
          .map(
            (e) => {
              'student_id': e.student.id,
              'status': e.status.value,
              if (e.notes.trim().isNotEmpty) 'notes': e.notes.trim(),
            },
          )
          .toList();

      await repo.markBulkAttendance(
        classId: widget.classId,
        date: _dateKey,
        records: records,
      );

      if (mounted) {
        setState(() => _hasExisting = true);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Đã lưu điểm danh ngày $_dateDisplay thành công!'),
            backgroundColor: AppColors.success,
          ),
        );
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Lỗi lưu điểm danh: $e'),
            backgroundColor: AppColors.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  void _copyZaloSummary() {
    if (_entries.isEmpty) return;

    final present = _entries.where((e) => e.status == AttendanceStatus.present).length;
    final lateList = _entries
        .where((e) => e.status == AttendanceStatus.late)
        .map((e) => e.student.fullName)
        .toList();
    final excusedList = _entries
        .where((e) => e.status == AttendanceStatus.excused)
        .map((e) => e.student.fullName)
        .toList();
    final absentList = _entries
        .where((e) => e.status == AttendanceStatus.absent)
        .map((e) => e.student.fullName)
        .toList();

    final lines = <String>[
      '[BÁO CÁO ĐIỂM DANH - LỚP ${widget.className}]',
      'Ngày: $_dateDisplay',
      'Tổng sĩ số: ${_entries.length} • Có mặt: $present',
      if (lateList.isNotEmpty) 'Đi muộn (${lateList.length}): ${lateList.join(', ')}',
      if (excusedList.isNotEmpty) 'Vắng có phép (${excusedList.length}): ${excusedList.join(', ')}',
      if (absentList.isNotEmpty) 'Vắng không phép (${absentList.length}): ${absentList.join(', ')}',
      if (lateList.isEmpty && excusedList.isEmpty && absentList.isEmpty) 'Lớp đi học đầy đủ 100%!',
    ];

    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Đã sao chép báo cáo điểm danh Zalo!')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final palette = ref.watch(accentColorProvider);
    final present = _entries.where((e) => e.status == AttendanceStatus.present).length;
    final absent = _entries.where((e) => e.status == AttendanceStatus.absent).length;
    final late = _entries.where((e) => e.status == AttendanceStatus.late).length;
    final excused = _entries.where((e) => e.status == AttendanceStatus.excused).length;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: Text(widget.className),
        actions: [
          IconButton(
            icon: const Icon(Icons.rate_review_outlined),
            tooltip: 'Gửi nhận xét buổi học',
            onPressed: _entries.isEmpty
                ? null
                : () => showSessionFeedbackSheet(
                      context,
                      ref,
                      classId: widget.classId,
                      className: widget.className,
                      date: _dateKey,
                      students: _entries
                          .map(
                            (e) => FeedbackStudentOption(
                              id: e.student.id,
                              fullName: e.student.fullName,
                              attendanceStatus: e.status.value,
                            ),
                          )
                          .toList(),
                    ),
          ),
          IconButton(
            icon: const Icon(Icons.copy_all_outlined),
            tooltip: 'Sao chép báo cáo Zalo',
            onPressed: _entries.isEmpty ? null : _copyZaloSummary,
          ),
          PopupMenuButton<String>(
            onSelected: (value) {
              if (value == 'all_present') {
                _markAll(AttendanceStatus.present);
              } else if (value == 'all_absent') {
                _markAll(AttendanceStatus.absent);
              } else if (value == 'reload') {
                _loadData();
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(value: 'all_present', child: Text('Tất cả có mặt')),
              PopupMenuItem(value: 'all_absent', child: Text('Tất cả vắng')),
              PopupMenuItem(value: 'reload', child: Text('Tải lại dữ liệu')),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          // Date picker bar
          Container(
            color: context.surfaceCard,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
            child: Row(
              children: [
                IconButton(
                  icon: const Icon(Icons.chevron_left),
                  onPressed: () => _changeDate(-1),
                ),
                Expanded(
                  child: InkWell(
                    onTap: _pickDate,
                    borderRadius: BorderRadius.circular(10),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(Icons.calendar_today, size: 16, color: palette.primary),
                          const SizedBox(width: 8),
                          Text(
                            _dateDisplay,
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: context.textPrimary,
                            ),
                          ),
                          if (_hasExisting) ...[
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: AppColors.success.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: const Text(
                                'Đã lưu',
                                style: TextStyle(
                                  fontSize: 10,
                                  color: AppColors.success,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
                TextButton(
                  onPressed: () {
                    setState(() => _selectedDate = DateTime.now());
                    _loadData();
                  },
                  child: const Text('Hôm nay'),
                ),
                IconButton(
                  icon: const Icon(Icons.chevron_right),
                  onPressed: () => _changeDate(1),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: context.borderSubtle),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                              const SizedBox(height: 12),
                              Text('Không thể tải danh sách điểm danh: $_error', textAlign: TextAlign.center),
                              const SizedBox(height: 12),
                              ElevatedButton.icon(
                                onPressed: _loadData,
                                icon: const Icon(Icons.refresh),
                                label: const Text('Thử lại'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : _entries.isEmpty
                        ? const Center(child: Text('Lớp này hiện chưa có học sinh ghi danh'))
                        : ListView.builder(
                            padding: const EdgeInsets.fromLTRB(12, 10, 12, 16),
                            itemCount: _entries.length,
                            itemBuilder: (context, index) {
                              final entry = _entries[index];
                              return _StudentAttendanceCard(
                                entry: entry,
                                onStatusChanged: (status) => setState(() => entry.status = status),
                                onEditNote: () => _editNote(entry),
                              );
                            },
                          ),
          ),
        ],
      ),
      bottomNavigationBar: GlassContainer(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
        borderRadius: 0,
        showBorder: false,
        child: SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _StatBadge(label: 'Có mặt', count: present, color: AppColors.present),
                  _StatBadge(label: 'Vắng', count: absent, color: AppColors.absent),
                  _StatBadge(label: 'Muộn', count: late, color: AppColors.late),
                  _StatBadge(label: 'Phép', count: excused, color: AppColors.excused),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _entries.isEmpty ? null : () => _markAll(AttendanceStatus.present),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: AppColors.success,
                        side: const BorderSide(color: AppColors.success),
                      ),
                      child: const Text('Tất cả có mặt', overflow: TextOverflow.ellipsis),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: (_isSaving || _entries.isEmpty) ? null : _saveAttendance,
                      icon: _isSaving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                valueColor: AlwaysStoppedAnimation(Colors.white),
                              ),
                            )
                          : const Icon(Icons.save, size: 18),
                      label: const Text('Lưu điểm danh'),
                      style: ElevatedButton.styleFrom(backgroundColor: palette.primary),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _StudentAttendanceCard extends StatelessWidget {
  final AttendanceEntry entry;
  final ValueChanged<AttendanceStatus> onStatusChanged;
  final VoidCallback onEditNote;

  const _StudentAttendanceCard({
    required this.entry,
    required this.onStatusChanged,
    required this.onEditNote,
  });

  @override
  Widget build(BuildContext context) {
    final hasNote = entry.notes.trim().isNotEmpty;

    return Card(
      color: context.surfaceCard,
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: context.borderSubtle),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 18,
                  backgroundColor: AppColors.student.withAlpha(30),
                  child: Text(
                    entry.student.initial,
                    style: const TextStyle(color: AppColors.student, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        entry.student.fullName,
                        style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary),
                      ),
                      if (entry.student.studentCode != null)
                        Text(
                          entry.student.studentCode!,
                          style: const TextStyle(color: AppColors.textMuted, fontSize: 11),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  icon: Icon(
                    hasNote ? Icons.sticky_note_2 : Icons.note_add_outlined,
                    size: 20,
                    color: hasNote ? AppColors.warning : AppColors.textMuted,
                  ),
                  tooltip: 'Ghi chú',
                  onPressed: onEditNote,
                ),
              ],
            ),
            if (hasNote) ...[
              const SizedBox(height: 4),
              Text(
                'Ghi chú: ${entry.notes}',
                style: TextStyle(fontSize: 12, color: context.textSecondary, fontStyle: FontStyle.italic),
              ),
            ],
            const SizedBox(height: 8),
            Row(
              children: [
                _StatusChoiceChip(
                  label: 'Có mặt',
                  selected: entry.status == AttendanceStatus.present,
                  color: AppColors.present,
                  onTap: () => onStatusChanged(AttendanceStatus.present),
                ),
                const SizedBox(width: 6),
                _StatusChoiceChip(
                  label: 'Vắng',
                  selected: entry.status == AttendanceStatus.absent,
                  color: AppColors.absent,
                  onTap: () => onStatusChanged(AttendanceStatus.absent),
                ),
                const SizedBox(width: 6),
                _StatusChoiceChip(
                  label: 'Muộn',
                  selected: entry.status == AttendanceStatus.late,
                  color: AppColors.late,
                  onTap: () => onStatusChanged(AttendanceStatus.late),
                ),
                const SizedBox(width: 6),
                _StatusChoiceChip(
                  label: 'Có phép',
                  selected: entry.status == AttendanceStatus.excused,
                  color: AppColors.excused,
                  onTap: () => onStatusChanged(AttendanceStatus.excused),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusChoiceChip extends StatelessWidget {
  final String label;
  final bool selected;
  final Color color;
  final VoidCallback onTap;

  const _StatusChoiceChip({
    required this.label,
    required this.selected,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 7),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? color : color.withAlpha(20),
            borderRadius: BorderRadius.circular(8),
            border: Border.all(color: selected ? color : color.withAlpha(70)),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: selected ? Colors.white : color,
            ),
          ),
        ),
      ),
    );
  }
}

class _StatBadge extends StatelessWidget {
  final String label;
  final int count;
  final Color color;

  const _StatBadge({required this.label, required this.count, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withAlpha(26),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        '$label: $count',
        style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 12),
      ),
    );
  }
}
