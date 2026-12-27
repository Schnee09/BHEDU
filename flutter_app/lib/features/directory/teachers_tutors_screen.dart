/// Teachers & Tutors Directory Screen backed by /api/teachers & /api/tutors
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../shared/providers/auth_provider.dart';

class TeachersTutorsScreen extends ConsumerStatefulWidget {
  final int initialTab;

  const TeachersTutorsScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<TeachersTutorsScreen> createState() => _TeachersTutorsScreenState();
}

class _TeachersTutorsScreenState extends ConsumerState<TeachersTutorsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  String _search = '';
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _teachers = const [];
  List<Map<String, dynamic>> _tutors = const [];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this, initialIndex: widget.initialTab);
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
      final results = await Future.wait([
        api.getJson('/api/teachers', queryParameters: {'limit': '200'}),
        api.getJson('/api/tutors', queryParameters: {'limit': '200'}),
      ]);
      final tData = results[0]['data'] is Map ? results[0]['data'] as Map : results[0];
      final gData = results[1]['data'] is Map ? results[1]['data'] as Map : results[1];
      final rawTeachers = tData['teachers'] ?? results[0]['teachers'];
      final rawTutors = gData['tutors'] ?? results[1]['tutors'];

      if (!mounted) return;
      setState(() {
        _teachers = rawTeachers is List ? rawTeachers.whereType<Map<String, dynamic>>().toList() : const [];
        _tutors = rawTutors is List ? rawTutors.whereType<Map<String, dynamic>>().toList() : const [];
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

  Future<void> _openCreateDialog() async {
    final isTutor = _tabController.index == 1;
    final nameCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final specCtrl = TextEditingController();

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isTutor ? 'Thêm gia sư / học kèm' : 'Thêm giáo viên'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Họ và tên *')),
              const SizedBox(height: 10),
              TextField(
                controller: emailCtrl,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: phoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Số điện thoại'),
              ),
              const SizedBox(height: 10),
              TextField(controller: specCtrl, decoration: const InputDecoration(labelText: 'Chuyên môn / Môn dạy')),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            onPressed: () async {
              if (nameCtrl.text.trim().isEmpty) return;
              try {
                await ref.read(webApiClientProvider).postJson(
                  isTutor ? '/api/tutors' : '/api/teachers',
                  body: {
                    'full_name': nameCtrl.text.trim(),
                    if (emailCtrl.text.trim().isNotEmpty) 'email': emailCtrl.text.trim(),
                    if (phoneCtrl.text.trim().isNotEmpty) 'phone': phoneCtrl.text.trim(),
                    if (specCtrl.text.trim().isNotEmpty) 'specialization': specCtrl.text.trim(),
                  },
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
            child: const Text('Tạo mới'),
          ),
        ],
      ),
    );

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã thêm thành công!'), backgroundColor: AppColors.success),
      );
      _load();
    }
  }

  Widget _buildList(List<Map<String, dynamic>> items, {required bool isTutor}) {
    final filtered = items.where((item) {
      if (_search.isEmpty) return true;
      final hay = [
        item['full_name'] ?? '',
        item['email'] ?? '',
        item['phone'] ?? '',
        item['specialization'] ?? '',
        item['department'] ?? '',
      ].join(' ').toLowerCase();
      return hay.contains(_search);
    }).toList();

    if (filtered.isEmpty) {
      return ListView(
        children: [
          const SizedBox(height: 80),
          Center(
            child: Text(
              isTutor ? 'Chưa có gia sư nào phù hợp' : 'Chưa có giáo viên nào phù hợp',
              style: TextStyle(color: context.textSecondary),
            ),
          ),
        ],
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 80),
      itemCount: filtered.length,
      itemBuilder: (context, index) {
        final item = filtered[index];
        final name = (item['full_name'] as String?) ?? 'Chưa đặt tên';
        final spec = (item['specialization'] ?? item['department']) as String?;
        final email = item['email'] as String?;
        final phone = item['phone'] as String?;
        final hourly = item['hourly_rate'] as num?;

        return Card(
          color: context.surfaceCard,
          margin: const EdgeInsets.only(bottom: 10),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
            side: BorderSide(color: context.borderSubtle),
          ),
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: (isTutor ? AppColors.warning : AppColors.teacher).withAlpha(28),
              child: Text(
                name.isNotEmpty ? name[0].toUpperCase() : 'G',
                style: TextStyle(
                  color: isTutor ? AppColors.warning : AppColors.teacher,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            title: Text(name, style: TextStyle(fontWeight: FontWeight.w600, color: context.textPrimary)),
            subtitle: Text(
              [
                if (spec != null && spec.isNotEmpty) spec,
                if (phone != null && phone.isNotEmpty) phone,
                if (email != null && email.isNotEmpty) email,
                if (isTutor && hourly != null) '${hourly.toInt()} đ/giờ',
              ].join(' • '),
              style: TextStyle(fontSize: 12, color: context.textSecondary),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final isManagement = ref.watch(authNotifierProvider).value?.isManagement ?? false;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Giáo viên & Gia sư'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
        ],
        bottom: TabBar(
          controller: _tabController,
          tabs: [
            Tab(text: 'Giáo viên (${_teachers.length})'),
            Tab(text: 'Gia sư (${_tutors.length})'),
          ],
        ),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
            child: TextField(
              decoration: InputDecoration(
                hintText: 'Tìm theo tên, SĐT, chuyên môn...',
                prefixIcon: const Icon(Icons.search),
                isDense: true,
                filled: true,
                fillColor: context.surfaceCard,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
              onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Center(child: Text('Lỗi tải danh bạ: $_error'))
                      : TabBarView(
                          controller: _tabController,
                          children: [
                            _buildList(_teachers, isTutor: false),
                            _buildList(_tutors, isTutor: true),
                          ],
                        ),
            ),
          ),
        ],
      ),
      floatingActionButton: isManagement
          ? FloatingActionButton.extended(
              onPressed: _openCreateDialog,
              icon: const Icon(Icons.person_add),
              label: const Text('Thêm mới'),
            )
          : null,
    );
  }
}
