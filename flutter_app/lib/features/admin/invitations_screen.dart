/// Invitations Screen - manage account invitations (/api/admin/invitations)
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class InvitationsScreen extends ConsumerStatefulWidget {
  const InvitationsScreen({super.key});

  @override
  ConsumerState<InvitationsScreen> createState() => _InvitationsScreenState();
}

class _InvitationsScreenState extends ConsumerState<InvitationsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _invites = const [];
  List<Map<String, dynamic>> _roles = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final json = await ref.read(webApiClientProvider).getJson('/api/admin/invitations');
      final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
      if (!mounted) return;
      setState(() {
        _invites = (data['invites'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
        _roles = (data['assignable_roles'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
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

  Future<void> _revoke(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Thu hồi lời mời'),
        content: const Text('Bạn có chắc muốn thu hồi lời mời chưa sử dụng này?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Thu hồi'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      await ref.read(webApiClientProvider).deleteJson('/api/admin/invitations/$id');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã thu hồi lời mời'), backgroundColor: AppColors.success),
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

  Future<void> _openCreateDialog() async {
    final emailCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final daysCtrl = TextEditingController(text: '7');
    String selectedRole = _roles.isNotEmpty ? (_roles.first['code'] as String? ?? 'staff') : 'staff';

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Tạo lời mời tài khoản'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Email (hoặc nhập SĐT bên dưới)'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Số điện thoại'),
                ),
                const SizedBox(height: 10),
                if (_roles.isNotEmpty)
                  DropdownButtonFormField<String>(
                    initialValue: _roles.any((r) => r['code'] == selectedRole) ? selectedRole : null,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Vai trò'),
                    items: _roles
                        .map((r) => DropdownMenuItem(value: r['code'] as String, child: Text((r['name'] as String?) ?? r['code'] as String)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setModalState(() => selectedRole = v);
                    },
                  ),
                const SizedBox(height: 10),
                TextField(
                  controller: daysCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(labelText: 'Hạn sử dụng (ngày, 1-30)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                if (emailCtrl.text.trim().isEmpty && phoneCtrl.text.trim().isEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Cần nhập email hoặc số điện thoại')),
                  );
                  return;
                }
                final days = (int.tryParse(daysCtrl.text.trim()) ?? 7).clamp(1, 30);
                try {
                  await ref.read(webApiClientProvider).postJson(
                    '/api/admin/invitations',
                    body: {
                      if (emailCtrl.text.trim().isNotEmpty) 'email': emailCtrl.text.trim(),
                      if (phoneCtrl.text.trim().isNotEmpty) 'phone': phoneCtrl.text.trim(),
                      'role': selectedRole,
                      'expires_in_days': days,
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
              child: const Text('Tạo lời mời'),
            ),
          ],
        ),
      ),
    );

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã tạo lời mời thành công!'), backgroundColor: AppColors.success),
      );
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Lời mời tài khoản'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(child: Padding(padding: const EdgeInsets.all(20), child: Text('Lỗi: $_error')))
                : _invites.isEmpty
                    ? ListView(
                        children: [
                          const SizedBox(height: 100),
                          Center(child: Text('Chưa có lời mời nào', style: TextStyle(color: context.textSecondary))),
                        ],
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 80),
                        itemCount: _invites.length,
                        itemBuilder: (context, idx) {
                          final inv = _invites[idx];
                          final id = (inv['id'] as String?) ?? '';
                          final token = (inv['token'] as String?) ?? '';
                          final usedAt = inv['used_at'] as String?;
                          final expiresAt = (inv['expires_at'] as String? ?? '').split('T').first;
                          final recipient = (inv['email'] ?? inv['phone'] ?? 'Chưa rõ').toString();
                          final role = (inv['role'] as String?) ?? '';
                          final isUsed = usedAt != null && usedAt.isNotEmpty;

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
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(recipient, style: TextStyle(fontWeight: FontWeight.bold, color: context.textPrimary)),
                                      ),
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                        decoration: BoxDecoration(
                                          color: (isUsed ? AppColors.success : AppColors.warning).withAlpha(26),
                                          borderRadius: BorderRadius.circular(10),
                                        ),
                                        child: Text(
                                          isUsed ? 'Đã sử dụng' : 'Đang chờ',
                                          style: TextStyle(
                                            fontSize: 11,
                                            fontWeight: FontWeight.bold,
                                            color: isUsed ? AppColors.success : AppColors.warning,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    'Vai trò: $role • Hết hạn: $expiresAt',
                                    style: TextStyle(fontSize: 12, color: context.textSecondary),
                                  ),
                                  if (!isUsed) ...[
                                    const SizedBox(height: 10),
                                    Row(
                                      children: [
                                        OutlinedButton.icon(
                                          onPressed: token.isEmpty
                                              ? null
                                              : () {
                                                  Clipboard.setData(
                                                    ClipboardData(text: 'https://bhedu.vercel.app/register?token=$token'),
                                                  );
                                                  ScaffoldMessenger.of(context).showSnackBar(
                                                    const SnackBar(content: Text('Đã sao chép đường dẫn lời mời!')),
                                                  );
                                                },
                                          icon: const Icon(Icons.copy, size: 16),
                                          label: const Text('Sao chép link'),
                                        ),
                                        const SizedBox(width: 8),
                                        TextButton.icon(
                                          onPressed: id.isEmpty ? null : () => _revoke(id),
                                          style: TextButton.styleFrom(foregroundColor: AppColors.error),
                                          icon: const Icon(Icons.delete_outline, size: 16),
                                          label: const Text('Thu hồi'),
                                        ),
                                      ],
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        },
                      ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreateDialog,
        icon: const Icon(Icons.person_add_alt_1),
        label: const Text('Tạo lời mời'),
      ),
    );
  }
}
