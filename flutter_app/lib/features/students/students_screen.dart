/// Students Screen - List and manage students
library;

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/cache_service.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/students_repository.dart';
import '../../shared/providers/auth_provider.dart';

/// Students repository provider
final studentsRepositoryProvider = Provider<StudentsRepository>((ref) {
  return StudentsRepository();
});

/// Students list provider
final studentsListProvider = FutureProvider<List<ProfileModel>>((ref) async {
  final repo = ref.watch(studentsRepositoryProvider);
  return repo.getStudents();
});

/// Search query provider
final searchQueryProvider = StateProvider<String>((ref) => '');

/// Student status filter provider (null = show all)
final studentStatusFilterProvider = StateProvider<StudentStatus?>((ref) => null);

/// Student pagination limit provider
final studentsPageProvider = StateProvider<int>((ref) => 1);

/// Filtered students provider (supports multi-page loading via page * 50)
final filteredStudentsProvider = FutureProvider<List<ProfileModel>>((
  ref,
) async {
  final query = ref.watch(searchQueryProvider);
  final statusFilter = ref.watch(studentStatusFilterProvider);
  final maxPage = ref.watch(studentsPageProvider);
  final repo = ref.watch(studentsRepositoryProvider);

  const pageSize = 50;
  final collected = <ProfileModel>[];
  final seenIds = <String>{};

  for (int p = 1; p <= maxPage; p++) {
    final batch = await repo.getStudents(
      page: p,
      limit: pageSize,
      search: query.isEmpty ? null : query,
      status: statusFilter?.value,
    );
    for (final s in batch) {
      if (seenIds.add(s.id)) collected.add(s);
    }
    if (batch.length < pageSize) break;
  }

  ref.read(studentsOfflineCacheProvider.notifier).state = CacheService.lastFetchWasOffline;
  return collected;
});

class StudentsScreen extends ConsumerStatefulWidget {
  const StudentsScreen({super.key});

  @override
  ConsumerState<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends ConsumerState<StudentsScreen> {
  final _searchController = TextEditingController();
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _showAddStudentDialog() async {
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => const _AddStudentDialog(),
    );

    if (result == true) {
      ref.invalidate(filteredStudentsProvider);
    }
  }

  Future<void> _showFilterDialog() async {
    await showDialog(
      context: context,
      builder: (context) => const _FilterDialog(),
    );
    // Invalidate after filter changes (provider already auto-rebuilds)
  }

  @override
  Widget build(BuildContext context) {
    final studentsAsync = ref.watch(filteredStudentsProvider);
    final statusFilter = ref.watch(studentStatusFilterProvider);
    final hasFilter = statusFilter != null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Học sinh'),
        actions: [
          IconButton(
            icon: Badge(
              isLabelVisible: hasFilter,
              child: const Icon(Icons.filter_list),
            ),
            onPressed: _showFilterDialog,
          ),
        ],
      ),
      body: Column(
        children: [
          if (ref.watch(studentsOfflineCacheProvider))
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              color: AppColors.warning.withAlpha(32),
              child: Text(
                'Đang xem dữ liệu lưu ngoại tuyến • ${CacheService.formatLastSync()}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.warning,
                ),
                textAlign: TextAlign.center,
              ),
            ),
          // Search bar
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Tìm kiếm học sinh...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchController.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        onPressed: () {
                          _debounce?.cancel();
                          _searchController.clear();
                          ref.read(studentsPageProvider.notifier).state = 1;
                          ref.read(searchQueryProvider.notifier).state = '';
                        },
                      )
                    : null,
                contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              ),
              onChanged: (value) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 350), () {
                  if (!mounted) return;
                  ref.read(studentsPageProvider.notifier).state = 1;
                  ref.read(searchQueryProvider.notifier).state = value;
                });
              },
            ),
          ),

          // Active filter chip
          if (hasFilter)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
              child: Row(
                children: [
                  FilterChip(
                    label: Text(statusFilter.labelVi),
                    selected: true,
                    onSelected: (_) {},
                    onDeleted: () {
                      ref.read(studentStatusFilterProvider.notifier).state = null;
                    },
                  ),
                ],
              ),
            ),

          // Students list
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(filteredStudentsProvider);
                await ref.read(filteredStudentsProvider.future);
              },
              child: studentsAsync.when(
                data: (students) {
                  final currentPage = ref.watch(studentsPageProvider);
                  final canLoadMore = students.length >= currentPage * 50;
                  return students.isEmpty
                      ? const _EmptyState()
                      : ListView.builder(
                          padding: const EdgeInsets.symmetric(horizontal: 16),
                          itemCount: students.length + (canLoadMore ? 1 : 0),
                          itemBuilder: (context, index) {
                            if (index == students.length) {
                              return Padding(
                                padding: const EdgeInsets.symmetric(vertical: 12),
                                child: Center(
                                  child: OutlinedButton.icon(
                                    onPressed: () {
                                      ref.read(studentsPageProvider.notifier).state =
                                          currentPage + 1;
                                    },
                                    icon: const Icon(Icons.expand_more),
                                    label: const Text('Tải thêm học sinh'),
                                  ),
                                ),
                              );
                            }
                            return _StudentCard(student: students[index]);
                          },
                        );
                },
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.error_outline, size: 48, color: AppColors.error),
                      const SizedBox(height: 16),
                      Text('Lỗi: $e'),
                      TextButton(
                        onPressed: () => ref.invalidate(filteredStudentsProvider),
                        child: const Text('Thử lại'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
      floatingActionButton:
          ref.watch(authNotifierProvider).value?.isManagement == true
          ? FloatingActionButton.extended(
              onPressed: _showAddStudentDialog,
              icon: const Icon(Icons.person_add),
              label: const Text('Thêm học sinh'),
            )
          : null,
    );
  }
}

class _AddStudentDialog extends ConsumerStatefulWidget {
  const _AddStudentDialog();

  @override
  ConsumerState<_AddStudentDialog> createState() => _AddStudentDialogState();
}

class _AddStudentDialogState extends ConsumerState<_AddStudentDialog> {
  final _formKey = GlobalKey<FormState>();
  final _firstNameController = TextEditingController();
  final _lastNameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  DateTime? _dateOfBirth;
  bool _isSaving = false;

  @override
  void dispose() {
    _firstNameController.dispose();
    _lastNameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  Future<void> _selectDate() async {
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime.now().subtract(const Duration(days: 365 * 18)),
      firstDate: DateTime(1960),
      lastDate: DateTime.now(),
    );
    if (picked != null) {
      setState(() => _dateOfBirth = picked);
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSaving = true);

    try {
      final repo = ref.read(studentsRepositoryProvider);
      final fullName = '${_lastNameController.text.trim()} ${_firstNameController.text.trim()}'.trim();
      final res = await repo.createStudentViaApi(
        fullName: fullName,
        email: _emailController.text.trim(),
        password: '',
        phone: _phoneController.text.trim(),
        dateOfBirth: _dateOfBirth != null
            ? '${_dateOfBirth!.year.toString().padLeft(4, '0')}-${_dateOfBirth!.month.toString().padLeft(2, '0')}-${_dateOfBirth!.day.toString().padLeft(2, '0')}'
            : null,
      );
      final data = res['data'] is Map<String, dynamic> ? res['data'] as Map<String, dynamic> : res;
      final code = (data['student_code'] ?? res['student_code']) as String?;
      final tempPass = (res['tempPassword'] ?? data['tempPassword']) as String?;

      if (mounted) {
        Navigator.pop(context, true);
        await showDialog(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Đã tạo học sinh thành công'),
            content: SelectableText(
              [
                'Họ tên: $fullName',
                if (code != null && code.isNotEmpty) 'Mã học sinh: $code',
                if (tempPass != null && tempPass.isNotEmpty) 'Mật khẩu tạm: $tempPass',
              ].join('\n'),
            ),
            actions: [
              if (tempPass != null || code != null)
                TextButton(
                  onPressed: () {
                    Clipboard.setData(
                      ClipboardData(
                        text: 'Mã HS: ${code ?? ''}\nMật khẩu tạm: ${tempPass ?? ''}',
                      ),
                    );
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      const SnackBar(content: Text('Đã sao chép thông tin đăng nhập!')),
                    );
                  },
                  child: const Text('Sao chép'),
                ),
              ElevatedButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Đóng'),
              ),
            ],
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Lỗi: $e'),
            backgroundColor: AppColors.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isSaving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Thêm học sinh mới'),
      content: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _lastNameController,
                      decoration: const InputDecoration(labelText: 'Họ & Tên đệm'),
                      validator: (v) => v?.isEmpty == true ? 'Bắt buộc' : null,
                      textCapitalization: TextCapitalization.words,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextFormField(
                      controller: _firstNameController,
                      decoration: const InputDecoration(labelText: 'Tên'),
                      validator: (v) => v?.isEmpty == true ? 'Bắt buộc' : null,
                      textCapitalization: TextCapitalization.words,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _emailController,
                decoration: const InputDecoration(
                  labelText: 'Email',
                  hintText: 'Để trống nếu muốn tự động tạo',
                ),
                keyboardType: TextInputType.emailAddress,
              ),
              const SizedBox(height: 12),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: AppColors.info.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Text(
                  'Hệ thống tự tạo mật khẩu tạm thời và hiển thị ngay sau khi lưu để bạn sao chép gửi phụ huynh/học sinh.',
                  style: TextStyle(fontSize: 12),
                ),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _phoneController,
                decoration: const InputDecoration(labelText: 'Số điện thoại'),
                keyboardType: TextInputType.phone,
              ),
              const SizedBox(height: 16),
              InkWell(
                onTap: _selectDate,
                child: InputDecorator(
                  decoration: const InputDecoration(
                    labelText: 'Ngày sinh',
                    suffixIcon: Icon(Icons.calendar_today),
                  ),
                  child: Text(
                    _dateOfBirth == null
                        ? 'Chọn ngày sinh'
                        : _dateOfBirth!.toIso8601String().split('T')[0],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _isSaving ? null : () => Navigator.pop(context),
          child: const Text('Hủy'),
        ),
        ElevatedButton(
          onPressed: _isSaving ? null : _submit,
          child: _isSaving
              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Tạo mới'),
        ),
      ],
    );
  }
}

class _StudentCard extends StatelessWidget {
  final ProfileModel student;

  const _StudentCard({required this.student});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: context.surfaceMuted),
      ),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: AppColors.primary.withAlpha(20),
          child: Text(
            student.initial,
            style: const TextStyle(
              color: AppColors.primary,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        title: Text(
          student.fullName,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Wrap(
          spacing: 6,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            if (student.studentCode != null)
              Text(
                student.studentCode!,
                style: TextStyle(color: context.textSecondary, fontSize: 12),
              ),
            if (student.activeClasses.isNotEmpty)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.14),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  student.activeClasses.take(2).join(', ') +
                      (student.activeClasses.length > 2
                          ? ' +${student.activeClasses.length - 2}'
                          : ''),
                  style: const TextStyle(
                    color: AppColors.primary,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: _getStatusColor(student.status).withAlpha(30),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                student.status.labelVi,
                style: TextStyle(
                  color: _getStatusColor(student.status),
                  fontSize: 10,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
        trailing: const Icon(Icons.chevron_right, color: AppColors.textMuted),
        onTap: () {
          context.goNamed('student-detail', pathParameters: {'id': student.id});
        },
      ),
    );
  }

  Color _getStatusColor(StudentStatus status) {
    switch (status) {
      case StudentStatus.active:
        return AppColors.success;
      case StudentStatus.inactive:
        return AppColors.warning;
      case StudentStatus.graduated:
        return AppColors.info;
      case StudentStatus.suspended:
        return AppColors.error;
      case StudentStatus.transferred:
        return AppColors.textMuted;
    }
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.people_outline, size: 64, color: AppColors.textMuted),
          const SizedBox(height: 16),
          Text(
            'Không tìm thấy học sinh nào',
            style: TextStyle(color: context.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _FilterDialog extends ConsumerWidget {
  const _FilterDialog();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currentStatus = ref.watch(studentStatusFilterProvider);

    void setStatus(StudentStatus? value) {
      ref.read(studentStatusFilterProvider.notifier).state = value;
    }

    // Build status items as a list (needed for RadioGroup child)
    final statusItems = [
      _StatusOption(value: null, label: 'Tất cả'),
      ...StudentStatus.values.map(
        (s) => _StatusOption(value: s, label: s.labelVi),
      ),
    ];

    return AlertDialog(
      title: const Text('Lọc học sinh'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Trạng thái',
            style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
          ),
          const SizedBox(height: 8),
          RadioGroup<StudentStatus?>(
            groupValue: currentStatus,
            onChanged: (value) => setStatus(value),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: statusItems.map((option) {
                return RadioListTile<StudentStatus?>(
                  title: Text(option.label),
                  value: option.value,
                  contentPadding: EdgeInsets.zero,
                );
              }).toList(),
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () {
            setStatus(null);
            Navigator.pop(context);
          },
          child: const Text('Xóa bộ lọc'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Áp dụng'),
        ),
      ],
    );
  }
}

class _StatusOption {
  final StudentStatus? value;
  final String label;
  const _StatusOption({required this.value, required this.label});
}
