/// User Management Screen (Quản lý Người dùng & Đặt lại mật khẩu)
/// Backed by Web API: /api/admin/users
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class UsersManagementScreen extends ConsumerStatefulWidget {
  const UsersManagementScreen({super.key});

  @override
  ConsumerState<UsersManagementScreen> createState() => _UsersManagementScreenState();
}

class _UsersManagementScreenState extends ConsumerState<UsersManagementScreen> {
  final _searchCtrl = TextEditingController();
  String _roleFilter = 'all';
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _users = [];

  @override
  void initState() {
    super.initState();
    _loadUsers();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadUsers() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final params = <String, String>{
        'page': '1',
        'limit': '30',
        if (_roleFilter != 'all') 'role': _roleFilter,
        if (_searchCtrl.text.trim().isNotEmpty) 'search': _searchCtrl.text.trim(),
      };
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/users',
        queryParameters: params,
      );
      final raw = res['data'];
      final list = (raw is List ? raw : (raw is Map ? (raw['data'] as List? ?? []) : []))
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _users = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _resetPassword(Map<String, dynamic> user) async {
    final userId = user['id'] as String?;
    final name = (user['full_name'] as String?) ?? 'Người dùng';
    if (userId == null) return;

    final pwdCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Đặt lại mật khẩu — $name'),
        content: TextField(
          controller: pwdCtrl,
          decoration: const InputDecoration(
            labelText: 'Mật khẩu tạm mới (tối thiểu 8 ký tự)',
            hintText: 'VD: Bhedu@2026',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Xác nhận')),
        ],
      ),
    );

    final newPwd = pwdCtrl.text.trim();
    pwdCtrl.dispose();
    if (confirmed != true || !mounted) return;
    if (newPwd.length < 8) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Mật khẩu tạm phải có ít nhất 8 ký tự')),
      );
      return;
    }

    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/users/$userId/reset-password',
        body: {'new_password': newPwd, 'send_email': false},
      );
      if (mounted) {
        Clipboard.setData(ClipboardData(text: newPwd));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Đã đặt lại mật khẩu cho $name và sao chép vào bộ nhớ tạm!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Quản lý Người dùng'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadUsers),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchCtrl,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => _loadUsers(),
                  decoration: const InputDecoration(
                    hintText: 'Tìm tên, SĐT, email...',
                    prefixIcon: Icon(Icons.search),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(onPressed: _loadUsers, child: const Text('Tìm')),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final r in const [
                  ('all', 'Tất cả'),
                  ('student', 'Học sinh'),
                  ('parent', 'Phụ huynh'),
                  ('teacher', 'Giáo viên'),
                  ('staff', 'Lễ tân'),
                  ('admin', 'Quản trị'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(r.$2),
                      selected: _roleFilter == r.$1,
                      onSelected: (_) {
                        setState(() => _roleFilter = r.$1);
                        _loadUsers();
                      },
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (_loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(),
              ),
            )
          else if (_error != null)
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Text(_error!, style: const TextStyle(color: AppColors.error)),
            )
          else if (_users.isEmpty)
            const AppCard(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('Không tìm thấy tài khoản nào.')),
            )
          else
            ..._users.map((u) {
              final name = (u['full_name'] as String?) ?? 'Người dùng';
              final role = (u['role'] as String?) ?? 'student';
              final email = (u['email'] as String?) ?? '';
              final phone = (u['phone'] as String?) ?? '';

              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(name, style: const TextStyle(fontWeight: FontWeight.bold)),
                            Text(
                              '$role${phone.isNotEmpty ? ' • $phone' : ''}',
                              style: const TextStyle(fontSize: 12, color: AppColors.primary),
                            ),
                            if (email.isNotEmpty)
                              Text(
                                email,
                                style: TextStyle(
                                  fontSize: 11,
                                  color: context.textSecondary,
                                ),
                              ),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.key_outlined),
                        tooltip: 'Đặt lại mật khẩu',
                        onPressed: () => _resetPassword(u),
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}
