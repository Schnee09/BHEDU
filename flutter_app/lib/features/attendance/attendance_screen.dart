/// Attendance Screen - full Vietnamese UI, role-scoped for Management, Teacher, Parent, and Student
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../../core/utils/attendance_score.dart';
import '../../data/models/attendance_model.dart';
import '../../data/models/class_model.dart';
import '../../data/repositories/attendance_repository.dart';
import '../../data/repositories/classes_repository.dart';
import '../../shared/providers/auth_provider.dart';
import '../finance/finance_screen.dart';
import '../requests/quick_leave_sheet.dart';
import 'attendance_marking_screen.dart';
import 'attendance_reports_screen.dart';
import 'qr_scanner_screen.dart';

/// Attendance repository provider
final attendanceRepositoryProvider = Provider<AttendanceRepository>((ref) {
  return AttendanceRepository();
});

/// Selected date range provider (for student/parent history)
final attendanceDateRangeProvider = StateProvider<DateTimeRange?>((ref) => null);

/// Attendance list provider for a student
final attendanceListProvider = FutureProvider.family<List<AttendanceModel>, String>((ref, studentId) async {
  final repo = ref.watch(attendanceRepositoryProvider);
  final dateRange = ref.watch(attendanceDateRangeProvider);
  if (studentId.isEmpty) return [];

  final dateFrom = dateRange != null ? DateFormat('yyyy-MM-dd').format(dateRange.start) : null;
  final dateTo = dateRange != null ? DateFormat('yyyy-MM-dd').format(dateRange.end) : null;

  return repo.getStudentAttendance(
    studentId: studentId,
    dateFrom: dateFrom,
    dateTo: dateTo,
  );
});

/// Attendance summary provider for a student
final attendanceSummaryProvider = FutureProvider.family<Map<String, int>, String>((ref, studentId) async {
  final repo = ref.watch(attendanceRepositoryProvider);
  if (studentId.isEmpty) {
    return {'present': 0, 'absent': 0, 'late': 0, 'excused': 0};
  }
  return repo.getAttendanceSummary(studentId: studentId);
});

/// Role-scoped classes provider via Web API (/api/classes)
final attendanceClassesProvider = FutureProvider<List<ClassModel>>((ref) async {
  final repo = ClassesRepository();
  return repo.getClasses();
});

/// Today's attendance progress overview provider (for staff/admin/teacher)
final todayAttendanceOverviewProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final api = ref.read(webApiClientProvider);
  final res = await api.getJson('/api/attendance/today-overview');
  return (res['data'] as Map<String, dynamic>?) ?? const {};
});

/// Teacher classes alias kept for any legacy callers
final teacherClassesProvider = FutureProvider.family<List<ClassModel>, String>((ref, teacherId) async {
  final repo = ClassesRepository();
  return repo.getClasses();
});

class AttendanceScreen extends ConsumerWidget {
  const AttendanceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    final role = profile?.role ?? UserRole.student;
    final isStudent = role == UserRole.student;
    final isParent = role == UserRole.parent;
    final isTutor = role == UserRole.tutor;

    if (isTutor) {
      return Scaffold(
        backgroundColor: context.scaffoldBg,
        appBar: AppBar(title: const Text('Điểm danh học kèm')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.menu_book_rounded, size: 64, color: AppColors.primary),
                const SizedBox(height: 16),
                Text(
                  'Điểm danh buổi học kèm',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  'Với vai trò Gia sư, việc ghi nhận học sinh có mặt, vắng hoặc dời lịch được thực hiện trực tiếp trong mục Học kèm.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: context.textSecondary),
                ),
                const SizedBox(height: 20),
                ElevatedButton.icon(
                  onPressed: () => context.push('/tutoring'),
                  icon: const Icon(Icons.arrow_forward),
                  label: const Text('Mở mục Học kèm'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (isStudent || isParent) {
      return Scaffold(
        backgroundColor: context.scaffoldBg,
        appBar: AppBar(
          title: Text(isStudent ? 'Chuyên cần của tôi' : 'Chuyên cần của con'),
          actions: [
            IconButton(
              icon: const Icon(Icons.event_busy_outlined),
              tooltip: 'Xin nghỉ phép nhanh',
              onPressed: () async {
                String? studentId;
                String? studentName;
                if (isParent) {
                  final children = await ref.read(parentChildrenProvider.future);
                  if (children.isEmpty) {
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Bạn chưa có học sinh nào được liên kết'),
                        ),
                      );
                    }
                    return;
                  }
                  final selectedId = ref.read(selectedChildIdProvider);
                  final chosen = selectedId != null
                      ? children.firstWhere(
                          (c) => c.studentId == selectedId,
                          orElse: () => children.first,
                        )
                      : children.first;
                  studentId = chosen.studentId;
                  studentName = chosen.fullName;
                } else {
                  studentId = profile?.id;
                  studentName = profile?.fullName;
                }
                if (studentId == null || studentId.isEmpty || !context.mounted) {
                  return;
                }
                await showQuickLeaveSheet(
                  context,
                  ref,
                  studentId: studentId,
                  studentName: studentName,
                );
              },
            ),
            IconButton(
              icon: Icon(
                ref.watch(attendanceDateRangeProvider) != null
                    ? Icons.filter_alt_off
                    : Icons.calendar_month,
              ),
              tooltip: ref.watch(attendanceDateRangeProvider) != null
                  ? 'Bỏ lọc ngày'
                  : 'Lọc theo khoảng ngày',
              onPressed: () async {
                if (ref.read(attendanceDateRangeProvider) != null) {
                  ref.read(attendanceDateRangeProvider.notifier).state = null;
                  return;
                }
                final picked = await showDateRangePicker(
                  context: context,
                  firstDate: DateTime.now().subtract(const Duration(days: 365)),
                  lastDate: DateTime.now(),
                  locale: const Locale('vi'),
                );
                if (picked != null) {
                  ref.read(attendanceDateRangeProvider.notifier).state = picked;
                }
              },
            ),
          ],
        ),
        body: isStudent
            ? _StudentAttendanceView(studentId: profile?.id ?? '')
            : const _ParentAttendanceView(),
      );
    }

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        backgroundColor: context.scaffoldBg,
        appBar: AppBar(
          title: const Text('Điểm danh'),
          actions: [
            IconButton(
              icon: const Icon(Icons.analytics_outlined),
              tooltip: 'Báo cáo chuyên cần',
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (context) => const AttendanceReportsScreen(),
                  ),
                );
              },
            ),
            IconButton(
              icon: const Icon(Icons.qr_code_scanner),
              tooltip: 'Quét QR nhanh',
              onPressed: () {
                showClassSelection(
                  context,
                  ref,
                  profile?.id ?? '',
                  onClassSelected: (cls) {
                    Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (context) => QRScannerScreen(classId: cls.id),
                      ),
                    );
                  },
                );
              },
            ),
          ],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Điểm danh lớp'),
              Tab(text: 'Lịch sử'),
            ],
          ),
        ),
        body: const TabBarView(
          children: [
            _StaffClassesAttendanceTab(),
            _StaffAttendanceHistoryTab(),
          ],
        ),
      ),
    );
  }

  static void showClassSelection(
    BuildContext context,
    WidgetRef ref,
    String teacherId, {
    required void Function(ClassModel) onClassSelected,
  }) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => Consumer(
        builder: (context, ref, _) {
          final classesAsync = ref.watch(attendanceClassesProvider);

          return Container(
            height: MediaQuery.of(context).size.height * 0.72,
            decoration: BoxDecoration(
              color: context.scaffoldBg,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
            ),
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: context.borderSubtle,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Chọn lớp học',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: context.textPrimary,
                          ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.refresh),
                      tooltip: 'Tải lại',
                      onPressed: () => ref.invalidate(attendanceClassesProvider),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: classesAsync.when(
                    data: (classes) => classes.isEmpty
                        ? const _EmptyState(message: 'Hiện chưa có lớp học nào trong phạm vi quản lý')
                        : ListView.builder(
                            itemCount: classes.length,
                            itemBuilder: (context, index) {
                              final cls = classes[index];
                              return Card(
                                color: context.surfaceCard,
                                margin: const EdgeInsets.only(bottom: 8),
                                child: ListTile(
                                  title: Text(
                                    cls.name,
                                    style: TextStyle(
                                      fontWeight: FontWeight.w600,
                                      color: context.textPrimary,
                                    ),
                                  ),
                                  subtitle: Text(
                                    [
                                      if (cls.subjectName != null) cls.subjectName!,
                                      if (cls.teacherName != null) cls.teacherName!,
                                      '${cls.enrolledCount ?? 0} học sinh',
                                    ].join(' • '),
                                    style: TextStyle(color: context.textSecondary, fontSize: 12),
                                  ),
                                  trailing: const Icon(Icons.chevron_right),
                                  onTap: () {
                                    Navigator.pop(context);
                                    onClassSelected(cls);
                                  },
                                ),
                              );
                            },
                          ),
                    loading: () => const Center(child: CircularProgressIndicator()),
                    error: (e, _) => Center(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text('Không thể tải danh sách lớp: $e', textAlign: TextAlign.center),
                            const SizedBox(height: 12),
                            OutlinedButton.icon(
                              onPressed: () => ref.invalidate(attendanceClassesProvider),
                              icon: const Icon(Icons.refresh),
                              label: const Text('Thử lại'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _ParentAttendanceView extends ConsumerWidget {
  const _ParentAttendanceView();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final childrenAsync = ref.watch(parentChildrenProvider);
    final selectedId = ref.watch(selectedChildIdProvider);

    return childrenAsync.when(
      data: (children) {
        if (children.isEmpty) {
          return const _EmptyState(
            message: 'Chưa có học sinh nào được liên kết. Vui lòng liên hệ trung tâm.',
          );
        }

        final activeId = children.any((c) => c.studentId == selectedId)
            ? selectedId!
            : children.first.studentId;

        return Column(
          children: [
            if (children.length > 1)
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Row(
                  children: children.map((child) {
                    final isSelected = child.studentId == activeId;
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(child.fullName),
                        selected: isSelected,
                        onSelected: (_) {
                          ref.read(selectedChildIdProvider.notifier).state = child.studentId;
                        },
                      ),
                    );
                  }).toList(),
                ),
              ),
            Expanded(child: _StudentAttendanceView(studentId: activeId)),
          ],
        );
      },
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Không thể tải danh sách con: $e')),
    );
  }
}

class _StudentAttendanceView extends ConsumerWidget {
  final String studentId;

  const _StudentAttendanceView({required this.studentId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final summaryAsync = ref.watch(attendanceSummaryProvider(studentId));
    final attendanceAsync = ref.watch(attendanceListProvider(studentId));
    final dateRange = ref.watch(attendanceDateRangeProvider);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(attendanceSummaryProvider(studentId));
        ref.invalidate(attendanceListProvider(studentId));
      },
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (dateRange != null) ...[
              Chip(
                avatar: const Icon(Icons.date_range, size: 16),
                label: Text(
                  '${DateFormat('dd/MM/yyyy').format(dateRange.start)} - ${DateFormat('dd/MM/yyyy').format(dateRange.end)}',
                ),
                onDeleted: () => ref.read(attendanceDateRangeProvider.notifier).state = null,
              ),
              const SizedBox(height: 12),
            ],
            summaryAsync.when(
              data: (summary) => _AttendanceSummaryCards(summary: summary),
              loading: () => const SizedBox(
                height: 120,
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (e, _) => Text('Lỗi tải thống kê: $e', style: const TextStyle(color: AppColors.error)),
            ),
            const SizedBox(height: 24),
            Text(
              'Lịch sử điểm danh gần đây',
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: context.textPrimary,
                  ),
            ),
            const SizedBox(height: 12),
            attendanceAsync.when(
              data: (records) => records.isEmpty
                  ? const _EmptyState(message: 'Chưa có dữ liệu điểm danh')
                  : Column(
                      children: records.map((record) => _AttendanceRecordCard(record: record)).toList(),
                    ),
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Text('Lỗi tải lịch sử: $e', style: const TextStyle(color: AppColors.error)),
            ),
          ],
        ),
      ),
    );
  }
}

class _StaffClassesAttendanceTab extends ConsumerStatefulWidget {
  const _StaffClassesAttendanceTab();

  @override
  ConsumerState<_StaffClassesAttendanceTab> createState() => _StaffClassesAttendanceTabState();
}

class _StaffClassesAttendanceTabState extends ConsumerState<_StaffClassesAttendanceTab> {
  String _search = '';
  String _selectedGrade = 'all';

  @override
  Widget build(BuildContext context) {
    final classesAsync = ref.watch(attendanceClassesProvider);

    return Column(
      children: [
        const _TodayOverviewBar(),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: TextField(
            decoration: InputDecoration(
              hintText: 'Tìm lớp học, môn học, giáo viên...',
              prefixIcon: const Icon(Icons.search),
              isDense: true,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              filled: true,
              fillColor: context.surfaceCard,
            ),
            onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Row(
            children: ['all', '6', '7', '8', '9', '10', '11', '12'].map((grade) {
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(grade == 'all' ? 'Tất cả khối' : 'Khối $grade'),
                  selected: _selectedGrade == grade,
                  onSelected: (_) => setState(() => _selectedGrade = grade),
                ),
              );
            }).toList(),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => ref.invalidate(attendanceClassesProvider),
            child: classesAsync.when(
              data: (classes) {
                final filtered = classes.where((c) {
                  if (_selectedGrade != 'all') {
                    final matchesGrade = RegExp('^$_selectedGrade(?:[^0-9]|\$)', caseSensitive: false)
                        .hasMatch(c.name.trim());
                    if (!matchesGrade) return false;
                  }
                  if (_search.isEmpty) return true;
                  final haystack = [
                    c.name,
                    c.subjectName ?? '',
                    c.teacherName ?? '',
                    c.roomName ?? '',
                  ].join(' ').toLowerCase();
                  return haystack.contains(_search);
                }).toList();

                if (filtered.isEmpty) {
                  return const _EmptyState(message: 'Không tìm thấy lớp học phù hợp');
                }

                return ListView.builder(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  itemCount: filtered.length,
                  itemBuilder: (context, index) {
                    final cls = filtered[index];
                    return Card(
                      color: context.surfaceCard,
                      margin: const EdgeInsets.only(bottom: 10),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                        side: BorderSide(color: context.borderSubtle),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            InkWell(
                              onTap: () => context.push('/classes/${cls.id}'),
                              child: Row(
                                children: [
                                  Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: AppColors.primary.withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: const Icon(Icons.class_, color: AppColors.primary),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          cls.name,
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 15,
                                            color: context.textPrimary,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          [
                                            if (cls.subjectName != null) cls.subjectName!,
                                            if (cls.teacherName != null) cls.teacherName!,
                                            '${cls.enrolledCount ?? 0} học sinh',
                                          ].join(' • '),
                                          style: TextStyle(color: context.textSecondary, fontSize: 12),
                                        ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: ElevatedButton.icon(
                                    onPressed: () {
                                      Navigator.push(
                                        context,
                                        MaterialPageRoute(
                                          builder: (context) => AttendanceMarkingScreen(
                                            classId: cls.id,
                                            className: cls.name,
                                          ),
                                        ),
                                      );
                                    },
                                    icon: const Icon(Icons.how_to_reg, size: 18),
                                    label: const Text('Điểm danh'),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                OutlinedButton.icon(
                                  onPressed: () {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (context) => QRScannerScreen(classId: cls.id),
                                      ),
                                    );
                                  },
                                  icon: const Icon(Icons.qr_code_scanner, size: 18),
                                  label: const Text('Quét QR'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('Lỗi tải danh sách lớp: $e', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: () => ref.invalidate(attendanceClassesProvider),
                      icon: const Icon(Icons.refresh),
                      label: const Text('Thử lại'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _StaffAttendanceHistoryTab extends ConsumerStatefulWidget {
  const _StaffAttendanceHistoryTab();

  @override
  ConsumerState<_StaffAttendanceHistoryTab> createState() => _StaffAttendanceHistoryTabState();
}

class _StaffAttendanceHistoryTabState extends ConsumerState<_StaffAttendanceHistoryTab> {
  DateTime _selectedDate = DateTime.now();
  String? _selectedClassId;
  bool _loading = true;
  String? _error;
  List<AttendanceModel> _records = const [];
  Map<String, int> _summary = const {'present': 0, 'absent': 0, 'late': 0, 'excused': 0};

  @override
  void initState() {
    super.initState();
    _loadHistory();
  }

  Future<void> _loadHistory() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dateStr = DateFormat('yyyy-MM-dd').format(_selectedDate);
      final result = await ref.read(attendanceRepositoryProvider).getAttendanceRecords(
            date: dateStr,
            classId: _selectedClassId,
            limit: 100,
          );
      if (!mounted) return;
      setState(() {
        _records = result.records;
        _summary = result.summary;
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

  @override
  Widget build(BuildContext context) {
    final classes = ref.watch(attendanceClassesProvider).value ?? const <ClassModel>[];

    return Column(
      children: [
        Container(
          color: context.surfaceCard,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final picked = await showDatePicker(
                          context: context,
                          initialDate: _selectedDate,
                          firstDate: DateTime.now().subtract(const Duration(days: 365)),
                          lastDate: DateTime.now().add(const Duration(days: 30)),
                        );
                        if (picked != null) {
                          setState(() => _selectedDate = picked);
                          _loadHistory();
                        }
                      },
                      icon: const Icon(Icons.calendar_today, size: 16),
                      label: Text(DateFormat('dd/MM/yyyy').format(_selectedDate)),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: DropdownButtonFormField<String?>(
                      initialValue: _selectedClassId,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Lọc lớp',
                        isDense: true,
                        contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                        border: OutlineInputBorder(),
                      ),
                      items: [
                        const DropdownMenuItem<String?>(value: null, child: Text('Tất cả lớp')),
                        ...classes.map(
                          (c) => DropdownMenuItem<String?>(
                            value: c.id,
                            child: Text(c.name, overflow: TextOverflow.ellipsis),
                          ),
                        ),
                      ],
                      onChanged: (value) {
                        setState(() => _selectedClassId = value);
                        _loadHistory();
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  _StatusChip(label: 'Có mặt', count: _summary['present'] ?? 0, color: AppColors.present),
                  _StatusChip(label: 'Vắng', count: _summary['absent'] ?? 0, color: AppColors.absent),
                  _StatusChip(label: 'Muộn', count: _summary['late'] ?? 0, color: AppColors.late),
                  _StatusChip(label: 'Có phép', count: _summary['excused'] ?? 0, color: AppColors.excused),
                ],
              ),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _loadHistory,
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text('Lỗi tải lịch sử: $_error', textAlign: TextAlign.center),
                            const SizedBox(height: 8),
                            OutlinedButton(onPressed: _loadHistory, child: const Text('Thử lại')),
                          ],
                        ),
                      )
                    : _records.isEmpty
                        ? ListView(
                            children: const [
                              _EmptyState(message: 'Chưa có lượt điểm danh nào trong ngày đã chọn'),
                            ],
                          )
                        : ListView.builder(
                            padding: const EdgeInsets.all(16),
                            itemCount: _records.length,
                            itemBuilder: (context, index) => _AttendanceRecordCard(
                              record: _records[index],
                              showStudentName: true,
                            ),
                          ),
          ),
        ),
      ],
    );
  }
}

class _TodayOverviewBar extends ConsumerWidget {
  const _TodayOverviewBar();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overviewAsync = ref.watch(todayAttendanceOverviewProvider);
    final data = overviewAsync.valueOrNull;
    if (data == null || data.isEmpty) return const SizedBox.shrink();

    final scheduled = (data['scheduled_today_count'] as num?)?.toInt() ?? 0;
    final marked = (data['marked_today_count'] as num?)?.toInt() ?? 0;
    final unmarked = (data['unmarked_today_count'] as num?)?.toInt() ?? 0;
    final absentToday = (data['absent_today'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();

    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.surfaceCard,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: context.borderSubtle),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.today, size: 18, color: AppColors.primary),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'Hôm nay: $marked/$scheduled ca đã điểm danh',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ),
              if (unmarked > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.warning.withValues(alpha: 0.16),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    '$unmarked chưa xong',
                    style: const TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.bold,
                      color: AppColors.warning,
                    ),
                  ),
                ),
            ],
          ),
          if (absentToday.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              'Vắng / muộn hôm nay (${absentToday.length}): ${absentToday.take(3).map((e) {
                final name = e['student_name']?.toString() ?? 'HS';
                final phone = e['parent_phone']?.toString();
                return phone != null && phone.isNotEmpty ? '$name ($phone)' : name;
              }).join(', ')}',
              style: TextStyle(fontSize: 11, color: context.textSecondary),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ],
      ),
    );
  }
}

class _AttendanceSummaryCards extends StatelessWidget {
  final Map<String, int> summary;

  const _AttendanceSummaryCards({required this.summary});

  @override
  Widget build(BuildContext context) {
    final present = summary['present'] ?? 0;
    final absent = summary['absent'] ?? 0;
    final late = summary['late'] ?? 0;
    final excused = summary['excused'] ?? 0;
    final conduct = calculateConductFromCounts(
      present: present,
      late: late,
      excused: excused,
      absent: absent,
    );

    final heroColor = conduct.isEmpty
        ? Colors.blueGrey
        : (conduct.score! >= 8.0
            ? AppColors.success
            : conduct.score! >= 6.5
                ? AppColors.warning
                : AppColors.error);

    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [heroColor, heroColor.withAlpha(190)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            children: [
              Text(
                conduct.isEmpty ? 'Chưa có dữ liệu' : '${conduct.score!.toStringAsFixed(1)} / 10',
                style: TextStyle(
                  fontSize: conduct.isEmpty ? 22 : 36,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                conduct.isEmpty
                    ? 'Điểm chuyên cần sẽ hiển thị sau buổi điểm danh đầu tiên'
                    : 'Điểm chuyên cần • ${conduct.rate}% • ${conduct.labelVi}',
                style: const TextStyle(color: Colors.white70, fontSize: 13),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 10),
              TextButton.icon(
                style: TextButton.styleFrom(
                  foregroundColor: Colors.white,
                  backgroundColor: Colors.white.withValues(alpha: 0.16),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                ),
                onPressed: () => context.push('/requests'),
                icon: const Icon(Icons.note_add_outlined, size: 16),
                label: const Text('Gửi đơn xin nghỉ phép', style: TextStyle(fontSize: 12)),
              ),
            ],
          ),
        ),
        if (!conduct.isEmpty && (absent > 0 || conduct.score! < 6.5)) ...[
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.warning.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.warning.withValues(alpha: 0.4)),
            ),
            child: Text(
              'Lưu ý: Hiện ghi nhận $absent buổi vắng không phép. Nếu nghỉ có lý do, vui lòng gửi đơn xin nghỉ phép để trung tâm cập nhật sang Có phép.',
              style: TextStyle(fontSize: 12, color: context.textPrimary),
            ),
          ),
        ],
        const SizedBox(height: 12),
        Row(
          children: [
            _StatusChip(label: 'Có mặt', count: present, color: AppColors.present),
            _StatusChip(label: 'Đi muộn', count: late, color: AppColors.late),
            _StatusChip(label: 'Có phép', count: excused, color: AppColors.excused),
            _StatusChip(label: 'Vắng', count: absent, color: AppColors.absent),
          ],
        ),
      ],
    );
  }
}

class _StatusChip extends StatelessWidget {
  final String label;
  final int count;
  final Color color;

  const _StatusChip({
    required this.label,
    required this.count,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 3),
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: color.withAlpha(26),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: color.withAlpha(80)),
        ),
        child: Column(
          children: [
            Text(
              '$count',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: color),
            ),
            Text(
              label,
              style: TextStyle(fontSize: 10, color: color, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

class _AttendanceRecordCard extends StatelessWidget {
  final AttendanceModel record;
  final bool showStudentName;

  const _AttendanceRecordCard({required this.record, this.showStudentName = false});

  @override
  Widget build(BuildContext context) {
    final statusColor = _getStatusColor(record.status);
    final title = showStudentName
        ? (record.studentName ?? 'Học sinh')
        : (record.className ?? record.date);
    final subtitleParts = <String>[
      if (showStudentName && record.className != null) record.className!,
      record.date,
      if (record.notes != null && record.notes!.trim().isNotEmpty) record.notes!.trim(),
    ];

    return Card(
      color: context.surfaceCard,
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(
            color: statusColor.withAlpha(28),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(_getStatusIcon(record.status), color: statusColor),
        ),
        title: Text(
          title,
          style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary),
        ),
        subtitle: Text(
          subtitleParts.join(' • '),
          style: TextStyle(color: context.textSecondary, fontSize: 12),
        ),
        trailing: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
          decoration: BoxDecoration(
            color: statusColor.withAlpha(28),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            record.status.labelVi,
            style: TextStyle(color: statusColor, fontWeight: FontWeight.w600, fontSize: 12),
          ),
        ),
      ),
    );
  }

  Color _getStatusColor(AttendanceStatus status) {
    switch (status) {
      case AttendanceStatus.present:
        return AppColors.present;
      case AttendanceStatus.absent:
        return AppColors.absent;
      case AttendanceStatus.late:
        return AppColors.late;
      case AttendanceStatus.excused:
        return AppColors.excused;
    }
  }

  IconData _getStatusIcon(AttendanceStatus status) {
    switch (status) {
      case AttendanceStatus.present:
        return Icons.check_circle;
      case AttendanceStatus.absent:
        return Icons.cancel;
      case AttendanceStatus.late:
        return Icons.schedule;
      case AttendanceStatus.excused:
        return Icons.info;
    }
  }
}

class _EmptyState extends StatelessWidget {
  final String message;

  const _EmptyState({required this.message});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(32),
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.inbox_outlined, size: 56, color: AppColors.textMuted),
            const SizedBox(height: 12),
            Text(
              message,
              style: TextStyle(color: context.textSecondary),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}
