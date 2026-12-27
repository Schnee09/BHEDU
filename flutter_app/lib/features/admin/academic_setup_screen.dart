/// Academic Setup Screen - Subjects, Academic Years, and Semesters management
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class AcademicSetupScreen extends ConsumerStatefulWidget {
  final int initialTab;

  const AcademicSetupScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<AcademicSetupScreen> createState() => _AcademicSetupScreenState();
}

class _AcademicSetupScreenState extends ConsumerState<AcademicSetupScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _subjects = const [];
  List<Map<String, dynamic>> _years = const [];
  List<Map<String, dynamic>> _semesters = const [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this, initialIndex: widget.initialTab);
    _load();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(webApiClientProvider);
      final res = await Future.wait([
        api.getJson('/api/subjects'),
        api.getJson('/api/admin/academic-years'),
        api.getJson('/api/admin/semesters'),
      ]);
      if (!mounted) return;
      setState(() {
        _subjects = (res[0]['subjects'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
        _years = (res[1]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
        _semesters = (res[2]['semesters'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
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

  Future<void> _activateSemester(String id) async {
    try {
      await ref.read(webApiClientProvider).postJson('/api/admin/semesters/$id/activate');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã kích hoạt học kỳ!'), backgroundColor: AppColors.success),
        );
        _load();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _openAddDialog() async {
    final tab = _tabController.index;
    final nameCtrl = TextEditingController();
    final codeCtrl = TextEditingController();
    final startCtrl = TextEditingController(text: '2026-09-01');
    final endCtrl = TextEditingController(text: '2027-05-31');

    final title = tab == 0
        ? 'Thêm môn học'
        : tab == 1
            ? 'Thêm năm học'
            : 'Thêm học kỳ';

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Tên *')),
              const SizedBox(height: 10),
              if (tab != 1)
                TextField(
                  controller: codeCtrl,
                  decoration: InputDecoration(
                    labelText: tab == 0 ? 'Mã môn * (VD: TOAN)' : 'Mã học kỳ * (VD: HK1-2627)',
                  ),
                ),
              if (tab != 0) ...[
                const SizedBox(height: 10),
                TextField(controller: startCtrl, decoration: const InputDecoration(labelText: 'Ngày bắt đầu (YYYY-MM-DD) *')),
                const SizedBox(height: 10),
                TextField(controller: endCtrl, decoration: const InputDecoration(labelText: 'Ngày kết thúc (YYYY-MM-DD) *')),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            onPressed: () async {
              if (nameCtrl.text.trim().isEmpty) return;
              try {
                final api = ref.read(webApiClientProvider);
                if (tab == 0) {
                  await api.postJson('/api/subjects', body: {
                    'name': nameCtrl.text.trim(),
                    'code': codeCtrl.text.trim().toUpperCase(),
                  });
                } else if (tab == 1) {
                  await api.postJson('/api/admin/academic-years', body: {
                    'name': nameCtrl.text.trim(),
                    'start_date': startCtrl.text.trim(),
                    'end_date': endCtrl.text.trim(),
                    'is_current': false,
                  });
                } else {
                  await api.postJson('/api/admin/semesters', body: {
                    'name': nameCtrl.text.trim(),
                    'code': codeCtrl.text.trim().toUpperCase(),
                    'start_date': startCtrl.text.trim(),
                    'end_date': endCtrl.text.trim(),
                    'is_active': false,
                  });
                }
                if (ctx.mounted) Navigator.pop(ctx, true);
              } catch (e) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
                  );
                }
              }
            },
            child: const Text('Tạo mới'),
          ),
        ],
      ),
    );

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã lưu thành công!'), backgroundColor: AppColors.success),
      );
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Danh mục học vụ'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Môn học'),
            Tab(text: 'Năm học'),
            Tab(text: 'Học kỳ'),
          ],
        ),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(child: Text('Lỗi tải danh mục: $_error'))
                : TabBarView(
                    controller: _tabController,
                    children: [
                      ListView.builder(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 80),
                        itemCount: _subjects.length,
                        itemBuilder: (context, idx) {
                          final s = _subjects[idx];
                          return Card(
                            color: context.surfaceCard,
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              leading: const CircleAvatar(
                                backgroundColor: AppColors.info,
                                child: Icon(Icons.book, color: Colors.white, size: 18),
                              ),
                              title: Text((s['name'] as String?) ?? '', style: const TextStyle(fontWeight: FontWeight.w600)),
                              subtitle: Text('Mã: ${s['code'] ?? '-'}'),
                            ),
                          );
                        },
                      ),
                      ListView.builder(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 80),
                        itemCount: _years.length,
                        itemBuilder: (context, idx) {
                          final y = _years[idx];
                          final isCurrent = y['is_current'] == true;
                          return Card(
                            color: context.surfaceCard,
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              leading: Icon(
                                Icons.date_range,
                                color: isCurrent ? AppColors.success : AppColors.textMuted,
                              ),
                              title: Text((y['name'] as String?) ?? '', style: const TextStyle(fontWeight: FontWeight.w600)),
                              subtitle: Text('${y['start_date'] ?? ''} → ${y['end_date'] ?? ''}'),
                              trailing: isCurrent
                                  ? Chip(
                                      label: const Text('Hiện tại', style: TextStyle(fontSize: 11, color: AppColors.success)),
                                      backgroundColor: AppColors.success.withAlpha(24),
                                    )
                                  : null,
                            ),
                          );
                        },
                      ),
                      ListView.builder(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 80),
                        itemCount: _semesters.length,
                        itemBuilder: (context, idx) {
                          final sem = _semesters[idx];
                          final isActive = sem['is_active'] == true;
                          final id = (sem['id'] as String?) ?? '';
                          return Card(
                            color: context.surfaceCard,
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              leading: Icon(
                                Icons.event_note,
                                color: isActive ? AppColors.success : AppColors.textMuted,
                              ),
                              title: Text((sem['name'] as String?) ?? '', style: const TextStyle(fontWeight: FontWeight.w600)),
                              subtitle: Text('${sem['code'] ?? ''} • ${sem['start_date'] ?? ''} → ${sem['end_date'] ?? ''}'),
                              trailing: isActive
                                  ? Chip(
                                      label: const Text('Đang mở', style: TextStyle(fontSize: 11, color: AppColors.success)),
                                      backgroundColor: AppColors.success.withAlpha(24),
                                    )
                                  : TextButton(
                                      onPressed: id.isEmpty ? null : () => _activateSemester(id),
                                      child: const Text('Kích hoạt'),
                                    ),
                            ),
                          );
                        },
                      ),
                    ],
                  ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openAddDialog,
        icon: const Icon(Icons.add),
        label: const Text('Thêm mới'),
      ),
    );
  }
}
