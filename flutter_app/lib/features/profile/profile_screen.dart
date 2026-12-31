/// Profile Screen - View, upload avatar, and edit user profile
library;

import 'dart:io';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../../data/models/profile_model.dart';
import '../../shared/providers/auth_provider.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authNotifierProvider);
    final profile = authState.value;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Hồ sơ cá nhân'),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings),
            onPressed: () {
              context.pushNamed('settings');
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          await ref.read(authNotifierProvider.notifier).refreshProfile();
        },
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              // Profile Header with avatar upload
              _ProfileHeader(profile: profile),
              const SizedBox(height: 24),

              // Profile Info Cards
              _ProfileInfoCard(
                title: 'Thông tin tài khoản',
                items: [
                  _InfoItem(icon: Icons.email, label: 'Email đăng nhập', value: profile?.email ?? '-'),
                  _InfoItem(
                    icon: Icons.alternate_email,
                    label: 'Email cá nhân',
                    value: (profile?.personalEmail?.isNotEmpty == true)
                        ? profile!.personalEmail!
                        : 'Chưa thiết lập',
                  ),
                  _InfoItem(
                    icon: Icons.phone,
                    label: 'Số điện thoại',
                    value: (profile?.phone?.isNotEmpty == true)
                        ? profile!.phone!
                        : 'Chưa thiết lập',
                  ),
                  _InfoItem(
                    icon: Icons.location_on_outlined,
                    label: 'Địa chỉ',
                    value: (profile?.address?.isNotEmpty == true)
                        ? profile!.address!
                        : 'Chưa thiết lập',
                  ),
                  _InfoItem(icon: Icons.badge, label: 'Vai trò', value: _getRoleLabel(profile?.role)),
                ],
              ),
              const SizedBox(height: 16),

              // Quick Actions
              _ProfileActionsCard(profile: profile),
            ],
          ),
        ),
      ),
    );
  }

  String _getRoleLabel(UserRole? role) {
    return role?.labelVi ?? '-';
  }
}

class _ProfileHeader extends ConsumerStatefulWidget {
  final ProfileModel? profile;

  const _ProfileHeader({this.profile});

  @override
  ConsumerState<_ProfileHeader> createState() => _ProfileHeaderState();
}

class _ProfileHeaderState extends ConsumerState<_ProfileHeader> {
  final _picker = ImagePicker();
  bool _uploading = false;

  Future<void> _pickAndUploadAvatar() async {
    if (_uploading) return;
    final source = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Wrap(
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Chọn từ thư viện'),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
            ListTile(
              leading: const Icon(Icons.camera_alt_outlined),
              title: const Text('Chụp ảnh mới'),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
          ],
        ),
      ),
    );
    if (source == null || !mounted) return;

    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 1024,
        maxHeight: 1024,
        imageQuality: 85,
      );
      if (picked == null || !mounted) return;

      setState(() => _uploading = true);
      await ref.read(webApiClientProvider).postMultipartFile(
        '/api/profile/avatar',
        fieldName: 'file',
        file: File(picked.path),
      );
      await ref.read(authNotifierProvider.notifier).refreshProfile();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Cập nhật ảnh đại diện thành công!'),
          backgroundColor: AppColors.success,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Lỗi tải ảnh đại diện: $e'),
          backgroundColor: AppColors.error,
        ),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.profile;
    final avatarUrl = profile?.avatarUrl?.trim();
    final hasAvatar = avatarUrl != null && avatarUrl.isNotEmpty;

    return Column(
      children: [
        // Avatar with upload badge
        GestureDetector(
          onTap: _pickAndUploadAvatar,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                width: 100,
                height: 100,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppColors.primary, AppColors.primaryDark],
                  ),
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primary.withAlpha(100),
                      blurRadius: 20,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                clipBehavior: Clip.antiAlias,
                child: hasAvatar
                    ? CachedNetworkImage(
                        imageUrl: avatarUrl,
                        fit: BoxFit.cover,
                        placeholder: (_, __) => const Center(
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        ),
                        errorWidget: (_, __, ___) => Center(
                          child: Text(
                            profile?.initial ?? '?',
                            style: const TextStyle(
                              fontSize: 40,
                              fontWeight: FontWeight.bold,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      )
                    : Center(
                        child: Text(
                          profile?.initial ?? '?',
                          style: const TextStyle(
                            fontSize: 40,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                      ),
              ),
              if (_uploading)
                Positioned.fill(
                  child: Container(
                    decoration: BoxDecoration(
                      color: Colors.black.withAlpha(120),
                      shape: BoxShape.circle,
                    ),
                    child: const Center(
                      child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                    ),
                  ),
                ),
              Positioned(
                right: 0,
                bottom: 0,
                child: Container(
                  width: 32,
                  height: 32,
                  decoration: BoxDecoration(
                    color: AppColors.primary,
                    shape: BoxShape.circle,
                    border: Border.all(color: context.surfaceCard, width: 2),
                  ),
                  child: const Icon(Icons.camera_alt, color: Colors.white, size: 16),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        // Name
        Text(
          profile?.fullName ?? 'Người dùng',
          style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
        ),
        const SizedBox(height: 4),
        // Role badge
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          decoration: BoxDecoration(
            color: _getRoleColor(profile?.role).withAlpha(30),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            _getRoleEmoji(profile?.role),
            style: TextStyle(
              color: _getRoleColor(profile?.role),
              fontWeight: FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }

  Color _getRoleColor(UserRole? role) {
    switch (role) {
      case UserRole.superAdmin:
      case UserRole.owner:
      case UserRole.admin:
        return AppColors.admin;
      case UserRole.staff:
        return AppColors.staff;
      case UserRole.teacher:
      case UserRole.tutor:
        return AppColors.teacher;
      case UserRole.parent:
        return AppColors.warning;
      case UserRole.student:
        return AppColors.student;
      case null:
        return AppColors.textMuted;
    }
  }

  String _getRoleEmoji(UserRole? role) {
    switch (role) {
      case UserRole.superAdmin:
        return '🛡️ Quản trị hệ thống';
      case UserRole.owner:
        return '🏛️ Chủ trung tâm';
      case UserRole.admin:
        return '👑 Quản trị viên';
      case UserRole.staff:
        return '👔 Lễ tân / Nhân sự';
      case UserRole.teacher:
        return '👨‍🏫 Giáo viên';
      case UserRole.tutor:
        return '📘 Gia sư / Học kèm';
      case UserRole.parent:
        return '👨‍👩‍👧 Phụ huynh';
      case UserRole.student:
        return '👨‍🎓 Học sinh';
      case null:
        return 'Người dùng';
    }
  }
}

class _ProfileInfoCard extends StatelessWidget {
  final String title;
  final List<_InfoItem> items;

  const _ProfileInfoCard({
    required this.title,
    required this.items,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: context.textSecondary,
                  ),
            ),
            const SizedBox(height: 16),
            ...items.map((item) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: AppColors.primary.withAlpha(20),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(item.icon, color: AppColors.primary, size: 20),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.label,
                              style: const TextStyle(
                                color: AppColors.textMuted,
                                fontSize: 12,
                              ),
                            ),
                            Text(
                              item.value,
                              style: const TextStyle(
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                )),
          ],
        ),
      ),
    );
  }
}

class _InfoItem {
  final IconData icon;
  final String label;
  final String value;

  _InfoItem({
    required this.icon,
    required this.label,
    required this.value,
  });
}

class _ProfileActionsCard extends ConsumerWidget {
  final ProfileModel? profile;

  const _ProfileActionsCard({this.profile});

  Future<void> _showChangePasswordDialog(BuildContext context, WidgetRef ref) async {
    final controller = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Đổi mật khẩu'),
        content: TextField(
          controller: controller,
          obscureText: true,
          decoration: const InputDecoration(
            labelText: 'Mật khẩu mới',
            hintText: 'Nhập ít nhất 6 ký tự',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Hủy'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Cập nhật'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final password = controller.text.trim();
      if (password.length < 6) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Mật khẩu phải có ít nhất 6 ký tự')),
          );
        }
        return;
      }

      try {
        await Supabase.instance.client.auth.updateUser(
          UserAttributes(password: password),
        );
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Đã đổi mật khẩu thành công'), backgroundColor: AppColors.success),
          );
        }
      } catch (e) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
          );
        }
      }
    }
  }

  Future<void> _showSupportDialog(BuildContext context) async {
    context.push('/help');
  }

  Future<void> _showEditProfileDialog(BuildContext context, WidgetRef ref) async {
    if (profile == null) return;

    final nameController = TextEditingController(text: profile!.fullName);
    final phoneController = TextEditingController(text: profile!.phone ?? '');
    final addressController = TextEditingController(text: profile!.address ?? '');
    final personalEmailController = TextEditingController(text: profile!.personalEmail ?? '');

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Chỉnh sửa hồ sơ'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: nameController,
                decoration: const InputDecoration(labelText: 'Họ và tên *'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: phoneController,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Số điện thoại'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: personalEmailController,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email cá nhân'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: addressController,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Địa chỉ'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Hủy'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Lưu'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      final fullName = nameController.text.trim();
      if (fullName.isEmpty) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Họ và tên không được để trống')),
          );
        }
      } else {
        try {
          await ref.read(webApiClientProvider).patchJson(
            '/api/profile',
            body: {
              'full_name': fullName,
              'phone': phoneController.text.trim(),
              'personal_email': personalEmailController.text.trim(),
              'address': addressController.text.trim(),
            },
          );

          await ref.read(authNotifierProvider.notifier).refreshProfile();

          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Cập nhật hồ sơ thành công'), backgroundColor: AppColors.success),
            );
          }
        } catch (e) {
          if (context.mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
            );
          }
        }
      }
    }

    nameController.dispose();
    phoneController.dispose();
    addressController.dispose();
    personalEmailController.dispose();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: Column(
        children: [
          _ActionTile(
            icon: Icons.person_outline,
            title: 'Chỉnh sửa hồ sơ',
            onTap: () => _showEditProfileDialog(context, ref),
          ),
          const Divider(height: 1),
          _ActionTile(
            icon: Icons.lock_outline,
            title: 'Đổi mật khẩu',
            onTap: () => _showChangePasswordDialog(context, ref),
          ),
          const Divider(height: 1),
          _ActionTile(
            icon: Icons.help_outline,
            title: 'Hỗ trợ & Phản hồi',
            onTap: () => _showSupportDialog(context),
          ),
          const Divider(height: 1),
          _ActionTile(
            icon: Icons.logout,
            title: 'Đăng xuất',
            isDestructive: true,
            onTap: () async {
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (context) => AlertDialog(
                  title: const Text('Đăng xuất'),
                  content: const Text('Bạn có chắc chắn muốn đăng xuất?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Hủy'),
                    ),
                    TextButton(
                      onPressed: () => Navigator.pop(context, true),
                      style: TextButton.styleFrom(foregroundColor: AppColors.error),
                      child: const Text('Đăng xuất'),
                    ),
                  ],
                ),
              );
              if (confirmed == true) {
                await ref.read(authNotifierProvider.notifier).logout();
              }
            },
          ),
        ],
      ),
    );
  }
}

class _ActionTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final VoidCallback onTap;
  final bool isDestructive;

  const _ActionTile({
    required this.icon,
    required this.title,
    required this.onTap,
    this.isDestructive = false,
  });

  @override
  Widget build(BuildContext context) {
    final color = isDestructive ? AppColors.error : context.textPrimary;

    return ListTile(
      leading: Icon(icon, color: color),
      title: Text(title, style: TextStyle(color: color)),
      trailing: isDestructive ? null : Icon(Icons.chevron_right, color: AppColors.textMuted),
      onTap: onTap,
    );
  }
}
