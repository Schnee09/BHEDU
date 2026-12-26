/// Enrollment Management Screen (Đăng ký / Chuyển lớp / Nghỉ học)
/// Backed by Web APIs: /api/classes and /api/admin/enrollments
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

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
      final res = await ref
          .read(webApiClientProvider)
          .getJson('/api/classes', queryParameters: {'pageSize': '100'});
      final list = (res['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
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
    if (id == null) return;
    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/admin/enrollments/$id',
        body: {'status': nextStatus},
      );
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
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi cập nhật: $e')));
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
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                  const SizedBox(height: 4),
                                  Text(
                                    isActive ? 'Đang học' : 'Đã nghỉ ($status)',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: isActive ? AppColors.success : AppColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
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
