/// Permissions Screen - role permission overrides via /api/admin/permissions & /api/admin/permissions/roles/:role
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';

class PermissionsScreen extends ConsumerStatefulWidget {
  const PermissionsScreen({super.key});

  @override
  ConsumerState<PermissionsScreen> createState() => _PermissionsScreenState();
}

class _PermissionsScreenState extends ConsumerState<PermissionsScreen> {
  static const _roles = [
    UserRole.owner,
    UserRole.admin,
    UserRole.staff,
    UserRole.teacher,
    UserRole.tutor,
    UserRole.parent,
    UserRole.student,
  ];

  UserRole _selectedRole = UserRole.staff;
  bool _loadingDefs = true;
  bool _loadingRole = false;
  String? _error;

  List<Map<String, dynamic>> _definitions = const [];
  Set<String> _basePermissions = {};
  Map<String, bool> _overrides = {}; // permission_code -> is_denied

  @override
  void initState() {
    super.initState();
    _loadDefinitions();
  }

  Future<void> _loadDefinitions() async {
    setState(() {
      _loadingDefs = true;
      _error = null;
    });
    try {
      final json = await ref.read(webApiClientProvider).getJson('/api/admin/permissions');
      final rawDefs = json['definitions'];
      if (!mounted) return;
      setState(() {
        _definitions = rawDefs is List ? rawDefs.whereType<Map<String, dynamic>>().toList() : const [];
        _loadingDefs = false;
      });
      await _loadRolePermissions();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loadingDefs = false;
      });
    }
  }

  Future<void> _loadRolePermissions() async {
    setState(() {
      _loadingRole = true;
      _error = null;
    });
    try {
      final json = await ref.read(webApiClientProvider).getJson(
            '/api/admin/permissions/roles/${_selectedRole.value}',
          );
      final base = (json['basePermissions'] as List? ?? []).whereType<String>().toSet();
      final ovList = (json['overrides'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      final ovMap = <String, bool>{
        for (final ov in ovList)
          if (ov['permission_code'] is String)
            ov['permission_code'] as String: ov['is_denied'] == true,
      };
      if (!mounted) return;
      setState(() {
        _basePermissions = base;
        _overrides = ovMap;
        _loadingRole = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loadingRole = false;
      });
    }
  }

  Future<void> _togglePermission(String code, bool nextEnabled) async {
    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/permissions/roles/${_selectedRole.value}',
        body: {
          'permission_code': code,
          'is_denied': !nextEnabled,
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã cập nhật phân quyền'), backgroundColor: AppColors.success),
        );
        _loadRolePermissions();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _resetOverride(String code) async {
    try {
      await ref.read(webApiClientProvider).deleteJson(
        '/api/admin/permissions/roles/${_selectedRole.value}?permission_code=${Uri.encodeQueryComponent(code)}',
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã khôi phục quyền mặc định')),
        );
        _loadRolePermissions();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final def in _definitions) {
      final cat = (def['category'] as String?) ?? 'Khác';
      grouped.putIfAbsent(cat, () => []).add(def);
    }

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Phân quyền vai trò'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _loadRolePermissions)],
      ),
      body: _loadingDefs
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
                  child: Row(
                    children: _roles.map((role) {
                      return Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(role.labelVi),
                          selected: _selectedRole == role,
                          onSelected: (_) {
                            setState(() => _selectedRole = role);
                            _loadRolePermissions();
                          },
                        ),
                      );
                    }).toList(),
                  ),
                ),
                Divider(height: 1, color: context.borderSubtle),
                Expanded(
                  child: _loadingRole
                      ? const Center(child: CircularProgressIndicator())
                      : _error != null
                          ? Center(child: Padding(padding: const EdgeInsets.all(20), child: Text('Lỗi: $_error', textAlign: TextAlign.center)))
                          : ListView(
                              padding: const EdgeInsets.all(14),
                              children: grouped.entries.map((entry) {
                                return Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(left: 4, top: 8, bottom: 8),
                                      child: Text(
                                        entry.key.toUpperCase(),
                                        style: TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold,
                                          color: context.textSecondary,
                                        ),
                                      ),
                                    ),
                                    Card(
                                      color: context.surfaceCard,
                                      margin: const EdgeInsets.only(bottom: 12),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(14),
                                        side: BorderSide(color: context.borderSubtle),
                                      ),
                                      child: Column(
                                        children: entry.value.map((def) {
                                          final code = (def['code'] as String?) ?? '';
                                          final name = (def['name'] as String?) ?? code;
                                          final desc = def['description'] as String?;
                                          final hasOverride = _overrides.containsKey(code);
                                          final isEnabled = hasOverride
                                              ? !(_overrides[code] ?? false)
                                              : _basePermissions.contains(code);

                                          return Column(
                                            children: [
                                              SwitchListTile(
                                                value: isEnabled,
                                                onChanged: (v) => _togglePermission(code, v),
                                                title: Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        name,
                                                        style: TextStyle(
                                                          fontSize: 14,
                                                          fontWeight: FontWeight.w600,
                                                          color: context.textPrimary,
                                                        ),
                                                      ),
                                                    ),
                                                    if (hasOverride)
                                                      Container(
                                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                                        decoration: BoxDecoration(
                                                          color: AppColors.warning.withAlpha(28),
                                                          borderRadius: BorderRadius.circular(8),
                                                        ),
                                                        child: const Text(
                                                          'Ghi đè',
                                                          style: TextStyle(fontSize: 10, color: AppColors.warning, fontWeight: FontWeight.bold),
                                                        ),
                                                      ),
                                                  ],
                                                ),
                                                subtitle: Column(
                                                  crossAxisAlignment: CrossAxisAlignment.start,
                                                  children: [
                                                    if (desc != null && desc.isNotEmpty)
                                                      Text(desc, style: TextStyle(fontSize: 11, color: context.textSecondary)),
                                                    Row(
                                                      children: [
                                                        Text(code, style: const TextStyle(fontSize: 10, color: AppColors.textMuted, fontFamily: 'monospace')),
                                                        if (hasOverride) ...[
                                                          const SizedBox(width: 8),
                                                          InkWell(
                                                            onTap: () => _resetOverride(code),
                                                            child: const Text(
                                                              'Khôi phục mặc định',
                                                              style: TextStyle(fontSize: 10, color: AppColors.primary, fontWeight: FontWeight.w600),
                                                            ),
                                                          ),
                                                        ],
                                                      ],
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              Divider(height: 1, color: context.borderSubtle),
                                            ],
                                          );
                                        }).toList(),
                                      ),
                                    ),
                                  ],
                                );
                              }).toList(),
                            ),
                ),
              ],
            ),
    );
  }
}
