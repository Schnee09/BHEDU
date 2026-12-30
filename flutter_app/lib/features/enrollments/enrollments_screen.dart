/// Enrollment Management Screen (Đăng ký / Chuyển lớp / Nghỉ học)
/// Backed by Web APIs: /api/classes and /api/admin/enrollments
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/classes_repository.dart';
import '../../data/repositories/students_repository.dart';

class EnrollmentsScreen extends ConsumerStatefulWidget {
  const EnrollmentsScreen({super.key});

  @override
  ConsumerState<EnrollmentsScreen> createState() => _EnrollmentsScreenState();
}

class _EnrollmentsScreenState extends ConsumerState<EnrollmentsScreen> {
  bool _loadingClasses = true;
  bool _loadingEnrollments = false;
  String? _error;

  List<Map<String, dynamic>> _classes = [];
  String? _selectedClassId;
  List<Map<String, dynamic>> _enrollments = [];

  @override
  void initState() {
    super.initState();
    _loadClasses();
  }

  Future<void> _loadClasses() async {
    setState(() {
      _loadingClasses = true;
      _error = null;
    });
    try {
      final allClasses = await ClassesRepository().getClasses();
      final list = allClasses
          .map((c) => <String, dynamic>{'id': c.id, 'name': c.name})
          .toList();
      if (mounted) {
        setState(() {
          _classes = list;
          _selectedClassId = list.isNotEmpty ? list.first['id'] as String? : null;
        });
      }
      if (_selectedClassId != null) {
        await _loadEnrollments(_selectedClassId!);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loadingClasses = false);
    }
  }

  Future<void> _loadEnrollments(String classId) async {
    setState(() {
      _loadingEnrollments = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/enrollments',
        queryParameters: {'class_id': classId, 'limit': '100'},
      );
      final raw = res['data'] ?? res['enrollments'] ?? [];
      final list = (raw is List ? raw : (raw is Map ? (raw['data'] as List? ?? []) : []))
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) {
        setState(() => _enrollments = list);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loadingEnrollments = false);
    }
  }

  Future<void> _updateStatus(Map<String, dynamic> enrollment, String nextStatus) async {
    final id = enrollment['id'] as String?;
    final studentObj = enrollment['student'] as Map<String, dynamic>? ??
        enrollment['profiles'] as Map<String, dynamic>?;
    final studentId = (studentObj?['id'] ?? enrollment['student_id'] ?? '').toString();
    if (id == null) return;

    try {
      if (nextStatus == 'enrolled') {
        if (_selectedClassId == null || studentId.isEmpty) return;
        await ClassesRepository().enrollStudent(
          classId: _selectedClassId!,
          studentId: studentId,
        );
      } else {
        final reasonCtrl = TextEditingController();
        final confirmed = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Xác nhận nghỉ học'),
            content: TextField(
              controller: reasonCtrl,
              decoration: const InputDecoration(
                labelText: 'Lý do nghỉ học (tối thiểu 3 ký tự)',
                hintText: 'VD: Phụ huynh báo tạm dừng học',
              ),
              maxLines: 2,
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Hủy'),
              ),
              ElevatedButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Xác nhận'),
              ),
            ],
          ),
        );
        final reason = reasonCtrl.text.trim();
        reasonCtrl.dispose();
        if (confirmed != true) return;
        if (reason.length < 3) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Vui lòng nhập lý do tối thiểu 3 ký tự'),
              ),
            );
          }
          return;
        }
        await ref.read(webApiClientProvider).patchJson(
          '/api/admin/enrollments/$id',
          body: {
            'action': 'end',
            'status': 'dropped',
            'end_date': DateFormat('yyyy-MM-dd').format(DateTime.now()),
            'reason': reason,
          },
        );
      }

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              nextStatus == 'enrolled'
                  ? 'Đã kích hoạt lại trạng thái Đang học'
                  : 'Đã chuyển học sinh sang trạng thái Đã nghỉ',
            ),
          ),
        );
        if (_selectedClassId != null) {
          await _loadEnrollments(_selectedClassId!);
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi cập nhật: $e')),
        );
      }
    }
  }

  Future<void> _openTransferDialog(Map<String, dynamic> enr) async {
    final id = enr['id'] as String?;
    final currentClassId = _selectedClassId;
    if (id == null || currentClassId == null) return;

    final targetOptions = _classes
        .where((c) => c['id'] != currentClassId)
        .toList();
    if (targetOptions.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Chưa có lớp khác để chuyển sang')),
      );
      return;
    }

    String targetClassId = targetOptions.first['id'] as String;
    final reasonCtrl = TextEditingController();
    final student = enr['student'] as Map<String, dynamic>? ?? enr['profiles'] as Map<String, dynamic>?;
    final studentName = (student?['full_name'] as String?) ?? 'Học sinh';

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('Chuyển lớp — $studentName'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                initialValue: targetClassId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Lớp chuyển đến'),
                items: targetOptions
                    .map((c) => DropdownMenuItem<String>(
                          value: c['id'] as String,
                          child: Text((c['name'] as String?) ?? 'Lớp học', overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setDialogState(() => targetClassId = v);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: reasonCtrl,
                decoration: const InputDecoration(
                  labelText: 'Lý do chuyển lớp (tối thiểu 3 ký tự)',
                  hintText: 'VD: Phụ huynh xin đổi lịch học',
                ),
                maxLines: 2,
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Chuyển lớp')),
          ],
        ),
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (confirmed != true || !mounted) return;
    if (reason.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập lý do chuyển lớp tối thiểu 3 ký tự')),
      );
      return;
    }

    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/admin/enrollments/$id',
        body: {
          'action': 'transfer',
          'to_class_id': targetClassId,
          'effective_date': DateFormat('yyyy-MM-dd').format(DateTime.now()),
          'reason': reason,
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã chuyển lớp học sinh thành công!')),
        );
        await _loadEnrollments(currentClassId);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi chuyển lớp: $e')),
        );
      }
    }
  }

  Future<void> _openEnrollDialog() async {
    final classId = _selectedClassId;
    if (classId == null) return;
    final className = (_classes.where((c) => c['id'] == classId).firstOrNull?['name'] as String?) ?? 'lớp';
    final existingIds = _enrollments
        .where((e) {
          final st = (e['status'] as String? ?? 'enrolled').toLowerCase();
          return st == 'enrolled' || st == 'active';
        })
        .map((e) => (e['student_id'] ?? (e['student'] is Map ? (e['student'] as Map)['id'] : null) ?? '').toString())
        .where((id) => id.isNotEmpty)
        .toSet();

    final searchCtrl = TextEditingController();
    List<ProfileModel> students = const [];
    bool loading = true;
    bool didInit = false;
    String? err;

    final picked = await showDialog<ProfileModel>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          Future<void> fetch(String q) async {
            setModalState(() {
              loading = true;
              err = null;
            });
            try {
              final list = await StudentsRepository().getStudents(
                search: q.trim().isEmpty ? null : q.trim(),
                limit: 50,
              );
              setModalState(() {
                students = list.where((s) => !existingIds.contains(s.id)).toList();
                loading = false;
              });
            } catch (e) {
              setModalState(() {
                err = '$e';
                loading = false;
              });
            }
          }

          if (!didInit) {
            didInit = true;
            Future.microtask(() => fetch(''));
          }

          return AlertDialog(
            title: Text('Ghi danh vào $className'),
            content: SizedBox(
              width: double.maxFinite,
              height: 340,
              child: Column(
                children: [
                  TextField(
                    controller: searchCtrl,
                    decoration: InputDecoration(
                      hintText: 'Tìm theo tên hoặc mã HS...',
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: IconButton(
                        icon: const Icon(Icons.arrow_forward),
                        onPressed: () => fetch(searchCtrl.text),
                      ),
                      isDense: true,
                      border: const OutlineInputBorder(),
                    ),
                    onSubmitted: fetch,
                  ),
                  const SizedBox(height: 10),
                  Expanded(
                    child: loading
                        ? const Center(child: CircularProgressIndicator())
                        : err != null
                            ? Center(child: Text('Lỗi: $err'))
                            : students.isEmpty
                                ? const Center(child: Text('Không tìm thấy học sinh'))
                                : ListView.builder(
                                    itemCount: students.length,
                                    itemBuilder: (c, i) {
                                      final s = students[i];
                                      return ListTile(
                                        dense: true,
                                        title: Text(s.fullName, style: const TextStyle(fontWeight: FontWeight.w600)),
                                        subtitle: Text(s.studentCode ?? s.gradeLevel ?? ''),
                                        trailing: const Icon(Icons.add_circle_outline, color: AppColors.primary),
                                        onTap: () => Navigator.pop(ctx, s),
                                      );
                                    },
                                  ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đóng')),
            ],
          );
        },
      ),
    );

    searchCtrl.dispose();
    if (picked == null) return;
    try {
      await ClassesRepository().enrollStudent(classId: classId, studentId: picked.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Đã ghi danh ${picked.fullName} vào $className!'),
            backgroundColor: AppColors.success,
          ),
        );
        await _loadEnrollments(classId);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi ghi danh: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Đăng ký & Chuyển lớp'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: _selectedClassId != null
                ? () => _loadEnrollments(_selectedClassId!)
                : _loadClasses,
          ),
        ],
      ),
      floatingActionButton: _selectedClassId == null
          ? null
          : FloatingActionButton.extended(
              onPressed: _openEnrollDialog,
              icon: const Icon(Icons.person_add_alt_1),
              label: const Text('Ghi danh HS'),
            ),
      body: _loadingClasses
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                DropdownButtonFormField<String>(
                  initialValue: _selectedClassId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Chọn lớp học'),
                  items: _classes
                      .map(
                        (c) => DropdownMenuItem<String>(
                          value: c['id'] as String,
                          child: Text(
                            (c['name'] as String?) ?? '',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (val) {
                    if (val == null) return;
                    setState(() => _selectedClassId = val);
                    _loadEnrollments(val);
                  },
                ),
                const SizedBox(height: 16),
                if (_error != null)
                  AppCard(
                    padding: const EdgeInsets.all(14),
                    child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                  )
                else if (_loadingEnrollments)
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.all(24),
                      child: CircularProgressIndicator(),
                    ),
                  )
                else if (_enrollments.isEmpty)
                  const AppCard(
                    padding: EdgeInsets.all(24),
                    child: Center(child: Text('Lớp này hiện chưa có học sinh ghi danh.')),
                  )
                else ...[
                  Text(
                    'Tổng ${_enrollments.length} ghi danh trong lớp',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                  ),
                  const SizedBox(height: 10),
                  ..._enrollments.map((enr) {
                    final student = enr['student'] as Map<String, dynamic>? ??
                        enr['profiles'] as Map<String, dynamic>?;
                    final studentId =
                        (student?['id'] ?? enr['student_id']) as String? ?? '';
                    final name = (student?['full_name'] as String?) ?? 'Học sinh';
                    final code = student?['student_code'] as String?;
                    final status = (enr['status'] as String?) ?? 'enrolled';
                    final isActive = status == 'enrolled' || status == 'active';

                    return Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: AppCard(
                        onTap: studentId.isNotEmpty
                            ? () => context.push('/students/$studentId')
                            : null,
                        padding: const EdgeInsets.all(14),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    name,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 14,
                                    ),
                                  ),
                                  if (code != null)
                                    Text(
                                      code,
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: context.textSecondary,
                                      ),
                                    ),
                                  const SizedBox(height: 4),
                                  Text(
                                    isActive ? 'Đang học' : 'Đã nghỉ ($status)',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: isActive ? AppColors.success : context.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (isActive) ...[
                              IconButton(
                                icon: const Icon(Icons.swap_horiz, size: 20),
                                tooltip: 'Chuyển lớp',
                                onPressed: () => _openTransferDialog(enr),
                              ),
                            ],
                            OutlinedButton(
                              onPressed: () =>
                                  _updateStatus(enr, isActive ? 'dropped' : 'enrolled'),
                              child: Text(isActive ? 'Nghỉ học' : 'Học lại'),
                            ),
                          ],
                        ),
                      ),
                    );
                  }),
                ],
              ],
            ),
    );
  }
}
