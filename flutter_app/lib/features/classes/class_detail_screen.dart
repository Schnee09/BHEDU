/// Class Detail Screen - full Vietnamese UI, real Web API bundle (students + timetable), edit class dialog
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../data/models/class_model.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/classes_repository.dart';
import '../../data/repositories/grades_repository.dart';
import '../../data/repositories/students_repository.dart';
import '../../shared/providers/auth_provider.dart';
import '../attendance/session_feedback_sheet.dart';
import 'classes_screen.dart';

final classDetailBundleProvider = FutureProvider.family<ClassDetailBundle?, String>((ref, classId) async {
  return ClassesRepository().getClassDetailWithTimetable(classId);
});

class ClassDetailScreen extends ConsumerWidget {
  final String classId;

  const ClassDetailScreen({super.key, required this.classId});

  String _dayLabel(dynamic dayOfWeek) {
    final day = (dayOfWeek as num?)?.toInt() ?? 0;
    const names = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
    if (day >= 0 && day < names.length) return names[day];
    return 'Thứ ${day + 2}';
  }

  Future<void> _showEditClassDialog(BuildContext context, WidgetRef ref, ClassModel cls) async {
    final nameCtrl = TextEditingController(text: cls.name);
    final roomCtrl = TextEditingController(text: cls.roomName ?? '');
    final scheduleCtrl = TextEditingController(text: cls.schedule ?? '');
    final capacityCtrl = TextEditingController(text: cls.capacity?.toString() ?? '');
    String? subjectId = cls.subjectId;
    List<SubjectOption> subjects = const [];
    try {
      subjects = await GradesRepository().getSubjects();
    } catch (_) {}

    if (!context.mounted) return;
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: const Text('Chỉnh sửa lớp học'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Tên lớp *'),
                ),
                const SizedBox(height: 12),
                if (subjects.isNotEmpty) ...[
                  DropdownButtonFormField<String?>(
                    initialValue: subjects.any((s) => s.id == subjectId) ? subjectId : null,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Môn học'),
                    items: [
                      const DropdownMenuItem<String?>(value: null, child: Text('Chưa chọn môn')),
                      ...subjects.map(
                        (s) => DropdownMenuItem<String?>(value: s.id, child: Text(s.name)),
                      ),
                    ],
                    onChanged: (v) => setState(() => subjectId = v),
                  ),
                  const SizedBox(height: 12),
                ],
                TextField(
                  controller: roomCtrl,
                  decoration: const InputDecoration(labelText: 'Phòng học'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: scheduleCtrl,
                  decoration: const InputDecoration(labelText: 'Lịch học'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: capacityCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Sĩ số tối đa'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty) return;
                try {
                  await ClassesRepository().updateClass(
                    cls.id,
                    name: nameCtrl.text,
                    subjectId: subjectId ?? '',
                    room: roomCtrl.text,
                    schedule: scheduleCtrl.text,
                    capacity: int.tryParse(capacityCtrl.text.trim()),
                  );
                  if (ctx.mounted) Navigator.pop(ctx, true);
                } catch (e) {
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
                    );
                  }
                }
              },
              child: const Text('Lưu'),
            ),
          ],
        ),
      ),
    );

    if (saved == true) {
      ref.invalidate(classDetailBundleProvider(classId));
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Đã cập nhật lớp học'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    }
  }

  Future<void> _showEnrollStudentDialog(
    BuildContext context,
    WidgetRef ref,
    ClassModel cls,
    List<ProfileModel> existingStudents,
  ) async {
    final enrolledIds = existingStudents.map((s) => s.id).toSet();
    final enrolled = await showDialog<bool>(
      context: context,
      builder: (ctx) => _EnrollStudentPickerDialog(
        classId: cls.id,
        className: cls.name,
        existingStudentIds: enrolledIds,
      ),
    );
    if (enrolled == true) {
      ref.invalidate(classDetailBundleProvider(classId));
      ref.invalidate(classesListProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Đã ghi danh học sinh vào lớp!'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    }
  }

  String _gradeEntryRoute(ClassModel cls) {
    final params = <String, String>{
      'classId': cls.id,
      'className': cls.name,
      if (cls.subjectId != null && cls.subjectId!.isNotEmpty) 'subjectId': cls.subjectId!,
      if (cls.subjectCode != null && cls.subjectCode!.isNotEmpty) 'subjectCode': cls.subjectCode!,
    };
    return Uri(path: '/grade-entry', queryParameters: params).toString();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bundleAsync = ref.watch(classDetailBundleProvider(classId));
    final profile = ref.watch(authNotifierProvider).value;
    final isManagement = profile?.isManagement ?? false;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Chi tiết lớp học'),
        actions: [
          if (isManagement || (ref.watch(authNotifierProvider).value?.role.isTeaching == true))
            IconButton(
              icon: const Icon(Icons.qr_code_scanner),
              tooltip: 'Quét QR điểm danh',
              onPressed: () => context.push('/qr-scanner?classId=$classId'),
            ),
          if (isManagement && bundleAsync.value != null)
            IconButton(
              icon: const Icon(Icons.edit_outlined),
              tooltip: 'Chỉnh sửa lớp',
              onPressed: () => _showEditClassDialog(context, ref, bundleAsync.value!.classModel),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(classDetailBundleProvider(classId)),
        child: bundleAsync.when(
          data: (bundle) {
            if (bundle == null) {
              return ListView(
                children: const [
                  SizedBox(height: 120),
                  Center(child: Text('Không tìm thấy lớp học')),
                ],
              );
            }
            final cls = bundle.classModel;
            final students = bundle.students;
            final slots = bundle.timetable;

            return SingleChildScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _ClassHeader(classModel: cls, studentCount: students.length),
                  if (isManagement ||
                      ref.watch(authNotifierProvider).value?.role.isTeaching ==
                          true) ...[
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        Expanded(
                          child: _QuickActionCard(
                            icon: Icons.how_to_reg,
                            label: 'Điểm danh',
                            color: AppColors.success,
                            onTap: () => context.push(
                              '/attendance-marking?classId=${cls.id}&className=${Uri.encodeComponent(cls.name)}',
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: _QuickActionCard(
                            icon: Icons.grade,
                            label: 'Nhập điểm',
                            color: AppColors.primary,
                            onTap: () => context.push(_gradeEntryRoute(cls)),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: _QuickActionCard(
                            icon: Icons.rate_review_outlined,
                            label: 'Nhận xét',
                            color: AppColors.info,
                            onTap: () => showSessionFeedbackSheet(
                              context,
                              ref,
                              classId: cls.id,
                              className: cls.name,
                              date: DateFormat('yyyy-MM-dd').format(DateTime.now()),
                              students: students
                                  .map(
                                    (s) => FeedbackStudentOption(
                                      id: s.id,
                                      fullName: s.fullName,
                                    ),
                                  )
                                  .toList(),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                  const SizedBox(height: 20),
                  _InfoSection(classModel: cls),
                  if (slots.isNotEmpty) ...[
                    const SizedBox(height: 20),
                    Text(
                      'Lịch học cố định (${slots.length})',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: context.textPrimary,
                          ),
                    ),
                    const SizedBox(height: 10),
                    ...slots.map((slot) {
                      final start = (slot['start_time'] as String? ?? '').replaceFirst(RegExp(r':00$'), '');
                      final end = (slot['end_time'] as String? ?? '').replaceFirst(RegExp(r':00$'), '');
                      final room = slot['room'] as String?;
                      final subj = slot['subject'] is Map ? (slot['subject'] as Map)['name'] as String? : null;
                      return Card(
                        color: context.surfaceCard,
                        margin: const EdgeInsets.only(bottom: 8),
                        child: ListTile(
                          leading: Container(
                            width: 42,
                            height: 42,
                            decoration: BoxDecoration(
                              color: AppColors.info.withAlpha(24),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(Icons.schedule, color: AppColors.info, size: 20),
                          ),
                          title: Text(
                            '${_dayLabel(slot['day_of_week'])} • $start - $end',
                            style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary),
                          ),
                          subtitle: Text(
                            [if (subj != null) subj, if (room != null && room.isNotEmpty) 'Phòng $room'].join(' • '),
                            style: TextStyle(fontSize: 12, color: context.textSecondary),
                          ),
                        ),
                      );
                    }),
                  ],
                  const SizedBox(height: 20),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Học sinh (${students.length})',
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                              fontWeight: FontWeight.bold,
                              color: context.textPrimary,
                            ),
                      ),
                      if (isManagement)
                        TextButton.icon(
                          onPressed: () => _showEnrollStudentDialog(context, ref, cls, students),
                          icon: const Icon(Icons.person_add_alt_1, size: 18),
                          label: const Text('Thêm học sinh'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (students.isEmpty)
                    const _EmptyState()
                  else
                    ...students.map((s) => _StudentTile(student: s)),
                  const SizedBox(height: 80),
                ],
              ),
            );
          },
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Không thể tải chi tiết lớp: $e', textAlign: TextAlign.center),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: () => ref.invalidate(classDetailBundleProvider(classId)),
                    icon: const Icon(Icons.refresh),
                    label: const Text('Thử lại'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      floatingActionButton: (bundleAsync.value == null ||
              !(isManagement || (profile?.role.isTeaching == true)))
          ? null
          : FloatingActionButton.extended(
              onPressed: () {
                final cls = bundleAsync.value!.classModel;
                context.push(
                  '/attendance-marking?classId=${cls.id}&className=${Uri.encodeComponent(cls.name)}',
                );
              },
              icon: const Icon(Icons.how_to_reg),
              label: const Text('Điểm danh'),
            ),
    );
  }
}

class _QuickActionCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickActionCard({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      color: context.surfaceCard,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              Icon(icon, size: 30, color: color),
              const SizedBox(height: 6),
              Text(label, style: TextStyle(fontWeight: FontWeight.w600, color: color)),
            ],
          ),
        ),
      ),
    );
  }
}

class _ClassHeader extends StatelessWidget {
  final ClassModel classModel;
  final int studentCount;

  const _ClassHeader({required this.classModel, required this.studentCount});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [AppColors.info, AppColors.info.withAlpha(185)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(
                  color: Colors.white.withAlpha(48),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(Icons.class_, color: Colors.white, size: 28),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      classModel.name,
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                    if (classModel.subjectName != null)
                      Text(classModel.subjectName!, style: TextStyle(color: Colors.white.withAlpha(210))),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _HeaderChip(icon: Icons.people, label: '$studentCount học sinh'),
              if (classModel.roomName != null && classModel.roomName!.isNotEmpty)
                _HeaderChip(icon: Icons.room, label: classModel.roomName!),
              if (classModel.capacity != null)
                _HeaderChip(icon: Icons.groups_outlined, label: 'Tối đa ${classModel.capacity}'),
            ],
          ),
        ],
      ),
    );
  }
}

class _HeaderChip extends StatelessWidget {
  final IconData icon;
  final String label;

  const _HeaderChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withAlpha(40),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: Colors.white),
          const SizedBox(width: 4),
          Text(label, style: const TextStyle(color: Colors.white, fontSize: 12)),
        ],
      ),
    );
  }
}

class _InfoSection extends StatelessWidget {
  final ClassModel classModel;

  const _InfoSection({required this.classModel});

  @override
  Widget build(BuildContext context) {
    return Card(
      color: context.surfaceCard,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            _InfoRow(icon: Icons.person, label: 'Giáo viên', value: classModel.teacherName ?? 'Chưa phân công'),
            _InfoRow(icon: Icons.book, label: 'Môn học', value: classModel.subjectName ?? 'Chưa gán'),
            _InfoRow(icon: Icons.room, label: 'Phòng học', value: classModel.roomName ?? 'Chưa gán'),
            _InfoRow(icon: Icons.schedule, label: 'Lịch học', value: classModel.schedule ?? 'Chưa thiết lập'),
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _InfoRow({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          Icon(icon, size: 18, color: AppColors.textMuted),
          const SizedBox(width: 10),
          Text(label, style: TextStyle(color: context.textSecondary)),
          const Spacer(),
          Flexible(
            child: Text(
              value,
              textAlign: TextAlign.end,
              style: TextStyle(fontWeight: FontWeight.w500, color: context.textPrimary),
            ),
          ),
        ],
      ),
    );
  }
}

class _StudentTile extends StatelessWidget {
  final ProfileModel student;

  const _StudentTile({required this.student});

  @override
  Widget build(BuildContext context) {
    return Card(
      color: context.surfaceCard,
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: AppColors.student.withAlpha(30),
          child: Text(
            student.initial,
            style: const TextStyle(color: AppColors.student, fontWeight: FontWeight.bold),
          ),
        ),
        title: Text(student.fullName, style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary)),
        subtitle: Text(
          student.studentCode ?? student.gradeLevel ?? '',
          style: TextStyle(color: context.textSecondary, fontSize: 12),
        ),
        trailing: const Icon(Icons.chevron_right, color: AppColors.textMuted),
        onTap: () => context.push('/students/${student.id}'),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(28),
      child: Center(
        child: Column(
          children: [
            const Icon(Icons.people_outline, size: 48, color: AppColors.textMuted),
            const SizedBox(height: 10),
            Text('Lớp này chưa có học sinh ghi danh', style: TextStyle(color: context.textSecondary)),
          ],
        ),
      ),
    );
  }
}

class _EnrollStudentPickerDialog extends StatefulWidget {
  final String classId;
  final String className;
  final Set<String> existingStudentIds;

  const _EnrollStudentPickerDialog({
    required this.classId,
    required this.className,
    required this.existingStudentIds,
  });

  @override
  State<_EnrollStudentPickerDialog> createState() => _EnrollStudentPickerDialogState();
}

class _EnrollStudentPickerDialogState extends State<_EnrollStudentPickerDialog> {
  final _searchCtrl = TextEditingController();
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  List<ProfileModel> _students = const [];

  @override
  void initState() {
    super.initState();
    _search('');
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await StudentsRepository().getStudents(
        search: q.trim().isEmpty ? null : q.trim(),
        limit: 50,
      );
      if (!mounted) return;
      setState(() {
        _students = list.where((s) => !widget.existingStudentIds.contains(s.id)).toList();
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _enroll(ProfileModel student) async {
    setState(() => _submitting = true);
    try {
      await ClassesRepository().enrollStudent(
        classId: widget.classId,
        studentId: student.id,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Lỗi ghi danh: $e'), backgroundColor: AppColors.error),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Thêm học sinh vào ${widget.className}'),
      content: SizedBox(
        width: double.maxFinite,
        height: 360,
        child: Column(
          children: [
            TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Tìm theo tên hoặc mã HS...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.arrow_forward),
                  onPressed: () => _search(_searchCtrl.text),
                ),
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              onSubmitted: _search,
            ),
            const SizedBox(height: 10),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Center(child: Text('Lỗi: $_error', textAlign: TextAlign.center))
                      : _students.isEmpty
                          ? const Center(child: Text('Không tìm thấy học sinh phù hợp'))
                          : ListView.builder(
                              itemCount: _students.length,
                              itemBuilder: (context, idx) {
                                final s = _students[idx];
                                return ListTile(
                                  dense: true,
                                  title: Text(s.fullName, style: const TextStyle(fontWeight: FontWeight.w600)),
                                  subtitle: Text(
                                    [
                                      if (s.studentCode != null) s.studentCode!,
                                      if (s.gradeLevel != null) s.gradeLevel!,
                                    ].join(' • '),
                                  ),
                                  trailing: _submitting
                                      ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                                      : const Icon(Icons.add_circle_outline, color: AppColors.primary),
                                  onTap: _submitting ? null : () => _enroll(s),
                                );
                              },
                            ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: _submitting ? null : () => Navigator.pop(context, false),
          child: const Text('Đóng'),
        ),
      ],
    );
  }
}
