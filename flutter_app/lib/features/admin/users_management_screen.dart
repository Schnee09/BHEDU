/// User Management Screen (Quản lý Người dùng, Tạo/Sửa/Khóa & Đặt lại mật khẩu)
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
  static const int _pageSize = 30;

  static const _roleLabels = <String, String>{
    'student': 'Học sinh',
    'parent': 'Phụ huynh',
    'teacher': 'Giáo viên',
    'tutor': 'Gia sư',
    'staff': 'Lễ tân',
    'admin': 'Quản trị',
    'owner': 'Chủ TT',
    'super_admin': 'Super Admin',
  };

  final _searchCtrl = TextEditingController();
  String _roleFilter = 'all';
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = false;
  int _page = 1;
  String? _error;
  List<Map<String, dynamic>> _users = [];

  @override
  void initState() {
    super.initState();
    _loadUsers(reset: true);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  bool _isUserActive(Map<String, dynamic> u) {
    final status = (u['status'] as String?) ?? 'active';
    return u['is_active'] != false && status != 'inactive' && status != 'suspended';
  }

  Future<void> _loadUsers({bool reset = false}) async {
    if (reset) {
      setState(() {
        _page = 1;
        _loading = true;
        _error = null;
      });
    } else {
      if (_loadingMore || !_hasMore) return;
      setState(() {
        _page += 1;
        _loadingMore = true;
      });
    }

    try {
      final params = <String, String>{
        'page': '$_page',
        'limit': '$_pageSize',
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

      final pagination = res['pagination'] is Map
          ? res['pagination'] as Map
          : (res['meta'] is Map ? res['meta'] as Map : null);
      final totalPages = (pagination?['totalPages'] ?? pagination?['total_pages']) as num?;
      final hasMore = totalPages != null
          ? _page < totalPages.toInt()
          : list.length >= _pageSize;

      if (!mounted) return;
      setState(() {
        _users = reset ? list : [..._users, ...list];
        _hasMore = hasMore;
      });
    } catch (e) {
      if (!mounted) return;
      if (!reset) _page = (_page - 1).clamp(1, 9999);
      setState(() => _error = e.toString());
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  Future<void> _openCreateUserDialog() async {
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final pwdCtrl = TextEditingController();
    String role = 'student';

    final createdData = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Tạo tài khoản mới'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Họ và tên *'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: role,
                  decoration: const InputDecoration(labelText: 'Vai trò'),
                  items: const [
                    DropdownMenuItem(value: 'student', child: Text('Học sinh')),
                    DropdownMenuItem(value: 'parent', child: Text('Phụ huynh')),
                    DropdownMenuItem(value: 'teacher', child: Text('Giáo viên')),
                    DropdownMenuItem(value: 'tutor', child: Text('Gia sư')),
                    DropdownMenuItem(value: 'staff', child: Text('Lễ tân')),
                    DropdownMenuItem(value: 'admin', child: Text('Quản trị')),
                  ],
                  onChanged: (v) {
                    if (v != null) setModalState(() => role = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Số điện thoại'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(
                    labelText: 'Email (để trống tự tạo)',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: pwdCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Mật khẩu (để trống tự tạo, >= 8 ký tự)',
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                final fullName = nameCtrl.text.trim();
                final pwd = pwdCtrl.text.trim();
                if (fullName.isEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Vui lòng nhập họ và tên')),
                  );
                  return;
                }
                if (pwd.isNotEmpty && pwd.length < 8) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Mật khẩu phải có ít nhất 8 ký tự')),
                  );
                  return;
                }
                try {
                  final res = await ref.read(webApiClientProvider).postJson(
                    '/api/admin/users',
                    body: {
                      'full_name': fullName,
                      'role': role,
                      if (phoneCtrl.text.trim().isNotEmpty) 'phone': phoneCtrl.text.trim(),
                      if (emailCtrl.text.trim().isNotEmpty) 'email': emailCtrl.text.trim(),
                      if (pwd.isNotEmpty) 'password': pwd,
                    },
                  );
                  final data = res['data'] is Map<String, dynamic>
                      ? res['data'] as Map<String, dynamic>
                      : <String, dynamic>{};
                  if (ctx.mounted) Navigator.pop(ctx, data);
                } catch (e) {
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx).showSnackBar(
                      SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
                    );
                  }
                }
              },
              child: const Text('Tạo tài khoản'),
            ),
          ],
        ),
      ),
    );

    nameCtrl.dispose();
    phoneCtrl.dispose();
    emailCtrl.dispose();
    pwdCtrl.dispose();

    if (createdData == null || !mounted) return;
    final createdEmail = (createdData['email'] as String?) ?? '';
    final tempPwd = (createdData['temp_password'] ?? createdData['password']) as String?;
    if (tempPwd != null && tempPwd.isNotEmpty && createdEmail.isNotEmpty) {
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Đã tạo tài khoản thành công'),
          content: SelectableText(
            'Email: $createdEmail\nMật khẩu tạm: $tempPwd',
          ),
          actions: [
            TextButton(
              onPressed: () {
                Clipboard.setData(
                  ClipboardData(text: 'Email: $createdEmail\nMật khẩu: $tempPwd'),
                );
                ScaffoldMessenger.of(ctx).showSnackBar(
                  const SnackBar(content: Text('Đã sao chép thông tin đăng nhập!')),
                );
              },
              child: const Text('Sao chép'),
            ),
            ElevatedButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đóng')),
          ],
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Đã tạo tài khoản thành công!'),
          backgroundColor: AppColors.success,
        ),
      );
    }
    _loadUsers(reset: true);
  }

  Future<void> _openEditUserDialog(Map<String, dynamic> user) async {
    final userId = user['id'] as String?;
    if (userId == null) return;

    final nameCtrl = TextEditingController(text: (user['full_name'] as String?) ?? '');
    final phoneCtrl = TextEditingController(text: (user['phone'] as String?) ?? '');
    const editableRoles = ['student', 'parent', 'teacher', 'tutor', 'staff', 'admin', 'owner'];
    final currentRole = (user['role'] as String?) ?? 'student';
    String role = editableRoles.contains(currentRole) ? currentRole : 'student';

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Chỉnh sửa tài khoản'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Họ và tên *'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: phoneCtrl,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Số điện thoại'),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: role,
                  decoration: const InputDecoration(labelText: 'Vai trò'),
                  items: editableRoles
                      .map(
                        (r) => DropdownMenuItem(
                          value: r,
                          child: Text(_roleLabels[r] ?? r),
                        ),
                      )
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setModalState(() => role = v);
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Họ và tên không được để trống')),
                  );
                  return;
                }
                try {
                  await ref.read(webApiClientProvider).putJson(
                    '/api/admin/users/$userId',
                    body: {
                      'full_name': nameCtrl.text.trim(),
                      'phone': phoneCtrl.text.trim().isEmpty ? null : phoneCtrl.text.trim(),
                      if (editableRoles.contains(currentRole)) 'role': role,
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
              child: const Text('Lưu'),
            ),
          ],
        ),
      ),
    );

    nameCtrl.dispose();
    phoneCtrl.dispose();

    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Đã cập nhật tài khoản thành công'),
          backgroundColor: AppColors.success,
        ),
      );
      _loadUsers(reset: true);
    }
  }

  Future<void> _toggleActive(Map<String, dynamic> user) async {
    final userId = user['id'] as String?;
    final name = (user['full_name'] as String?) ?? 'Người dùng';
    if (userId == null) return;
    final active = _isUserActive(user);

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(active ? 'Tạm khóa tài khoản' : 'Mở khóa tài khoản'),
        content: Text(
          active
              ? 'Bạn có chắc muốn tạm khóa tài khoản của $name?'
              : 'Bạn có chắc muốn mở khóa tài khoản của $name?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: active ? AppColors.error : AppColors.success,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(active ? 'Tạm khóa' : 'Mở khóa'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    try {
      await ref.read(webApiClientProvider).putJson(
        '/api/admin/users/$userId',
        body: {
          'is_active': !active,
          'status': active ? 'inactive' : 'active',
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(active ? 'Đã tạm khóa $name' : 'Đã mở khóa $name'),
            backgroundColor: AppColors.success,
          ),
        );
        _loadUsers(reset: true);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
        );
      }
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
          IconButton(icon: const Icon(Icons.refresh), onPressed: () => _loadUsers(reset: true)),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreateUserDialog,
        icon: const Icon(Icons.person_add),
        label: const Text('Tạo tài khoản'),
      ),
      body: RefreshIndicator(
        onRefresh: () => _loadUsers(reset: true),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
          children: [
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _searchCtrl,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _loadUsers(reset: true),
                    decoration: const InputDecoration(
                      hintText: 'Tìm tên, SĐT, email...',
                      prefixIcon: Icon(Icons.search),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                ElevatedButton(onPressed: () => _loadUsers(reset: true), child: const Text('Tìm')),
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
                    ('tutor', 'Gia sư'),
                    ('staff', 'Lễ tân'),
                    ('admin', 'Quản trị'),
                    ('owner', 'Chủ TT'),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(r.$2),
                        selected: _roleFilter == r.$1,
                        onSelected: (_) {
                          setState(() => _roleFilter = r.$1);
                          _loadUsers(reset: true);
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
            else if (_error != null && _users.isEmpty)
              AppCard(
                padding: const EdgeInsets.all(14),
                child: Text(_error!, style: const TextStyle(color: AppColors.error)),
              )
            else if (_users.isEmpty)
              const AppCard(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('Không tìm thấy tài khoản nào.')),
              )
            else ...[
              ..._users.map((u) {
                final name = (u['full_name'] as String?) ?? 'Người dùng';
                final role = (u['role'] as String?) ?? 'student';
                final roleLabel = _roleLabels[role] ?? role;
                final email = (u['email'] as String?) ?? '';
                final phone = (u['phone'] as String?) ?? '';
                final active = _isUserActive(u);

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
                              Row(
                                children: [
                                  Flexible(
                                    child: Text(
                                      name,
                                      style: const TextStyle(fontWeight: FontWeight.bold),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 7,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: (active ? AppColors.success : AppColors.error)
                                          .withAlpha(24),
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      active ? 'Đang hoạt động' : 'Tạm khóa',
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.bold,
                                        color: active ? AppColors.success : AppColors.error,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '$roleLabel${phone.isNotEmpty ? ' • $phone' : ''}',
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
                        PopupMenuButton<String>(
                          icon: const Icon(Icons.more_vert),
                          onSelected: (value) {
                            if (value == 'edit') _openEditUserDialog(u);
                            if (value == 'reset') _resetPassword(u);
                            if (value == 'toggle') _toggleActive(u);
                          },
                          itemBuilder: (_) => [
                            const PopupMenuItem(
                              value: 'edit',
                              child: Row(
                                children: [
                                  Icon(Icons.edit_outlined, size: 18),
                                  SizedBox(width: 8),
                                  Text('Chỉnh sửa'),
                                ],
                              ),
                            ),
                            const PopupMenuItem(
                              value: 'reset',
                              child: Row(
                                children: [
                                  Icon(Icons.key_outlined, size: 18),
                                  SizedBox(width: 8),
                                  Text('Đặt lại mật khẩu'),
                                ],
                              ),
                            ),
                            PopupMenuItem(
                              value: 'toggle',
                              child: Row(
                                children: [
                                  Icon(
                                    active ? Icons.lock_outline : Icons.lock_open_outlined,
                                    size: 18,
                                    color: active ? AppColors.error : AppColors.success,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    active ? 'Tạm khóa' : 'Mở khóa',
                                    style: TextStyle(
                                      color: active ? AppColors.error : AppColors.success,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
              if (_hasMore)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Center(
                    child: OutlinedButton.icon(
                      onPressed: _loadingMore ? null : () => _loadUsers(reset: false),
                      icon: _loadingMore
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.expand_more),
                      label: Text(_loadingMore ? 'Đang tải...' : 'Tải thêm'),
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
