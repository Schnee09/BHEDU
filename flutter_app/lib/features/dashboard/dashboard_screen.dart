/// Dashboard Screen for BH-EDU
/// Cross-platform synchronized with web design system
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/providers/customization_provider.dart';
import '../../core/services/app_update_service.dart';
import '../../core/services/notification_service.dart';
import '../../core/ui/ui_components.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/dashboard_repository.dart';
import '../../shared/providers/auth_provider.dart';
import '../../shared/widgets/glass_container.dart';
import '../finance/finance_screen.dart';
import 'widgets/activity_feed.dart';

/// Dashboard stats provider
final dashboardRepoProvider = Provider((ref) => DashboardRepository());
final dashboardStatsProvider = FutureProvider((ref) async {
  final repo = ref.watch(dashboardRepoProvider);
  final role = ref.watch(authNotifierProvider).value?.role;
  return repo.getStats(role: role);
});

class DashboardScreen extends ConsumerWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authNotifierProvider);
    final profile = authState.value;
    final unreadCount = ref.watch(
      notificationsProvider.select((s) => s.unreadCount),
    );

    final isDark = context.isDark;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Trang chủ'),
        elevation: 0,
        backgroundColor: Colors.transparent,
        actions: [
          if (profile != null &&
              !profile.isStudent &&
              !profile.isParent &&
              profile.role != UserRole.tutor)
            IconButton(
              icon: const Icon(Icons.search),
              tooltip: 'Tìm kiếm',
              onPressed: () => context.push('/search'),
            ),
          IconButton(
            icon: Icon(isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
            tooltip: isDark ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối',
            onPressed: () {
              ref
                  .read(customizationProvider.notifier)
                  .setThemeMode(isDark ? ThemeMode.light : ThemeMode.dark);
            },
          ),
          IconButton(
            icon: const Icon(Icons.help_outline),
            tooltip: 'Hướng dẫn sử dụng',
            onPressed: () => context.push('/help'),
          ),
          IconButton(
            icon: Badge.count(
              count: unreadCount,
              isLabelVisible: unreadCount > 0,
              child: const Icon(Icons.notifications_outlined),
            ),
            tooltip: 'Thông báo',
            onPressed: () => context.push('/notifications'),
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined),
            tooltip: 'Cài đặt',
            onPressed: () => context.push('/settings'),
          ),
        ],
      ),
      extendBodyBehindAppBar: true,
      body: authState.isLoading
          ? const _DashboardSkeleton()
          : RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(dashboardStatsProvider);
                if (profile?.isParent == true) {
                  ref.invalidate(parentLinksProvider);
                  ref.invalidate(parentChildrenProvider);
                }
                await ref.read(dashboardStatsProvider.future).catchError(
                      (_) => const DashboardStats(
                        totalStudents: 0,
                        totalTeachers: 0,
                        totalClasses: 0,
                        attendanceRate: 0,
                        averageGrade: 0,
                        todayLessons: 0,
                      ),
                    );
              },
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.only(
                  top: MediaQuery.of(context).padding.top + 60,
                  left: 16,
                  right: 16,
                  bottom: 24,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Welcome Card
                    _WelcomeCard(profile: profile)
                        .animate()
                        .fadeIn(duration: 400.ms)
                        .slideY(begin: 0.2, end: 0, curve: Curves.easeOutBack),
                    const _AppUpdateBanner(),
                    const SizedBox(height: 20),

                    // Parent dedicated "Con của tôi" hub
                    if (profile?.isParent == true) ...[
                      const SectionHeader(title: 'Con của tôi'),
                      const _ParentChildrenSection(),
                      const SizedBox(height: 20),
                    ],

                    // Quick Actions
                    SectionHeader(
                      title: 'Thao tác nhanh',
                    ).animate().fadeIn(delay: 100.ms),
                    _QuickActionsGrid(role: profile?.role ?? UserRole.student),
                    
                    const SizedBox(height: 24),

                    // Summary Section (Parents already see dedicated "Con của tôi" hub)
                    if (profile?.isParent != true) ...[
                      SectionHeader(
                        title: 'Tổng quan',
                      ).animate().fadeIn(delay: 200.ms),
                      _SummaryCards(role: profile?.role ?? UserRole.student),
                    ],

                    // Activity Feed Section (Management only — /api/admin/audit-logs)
                    if (profile?.isManagement == true) ...[
                      const SizedBox(height: 24),
                      const ActivityFeed()
                          .animate(delay: 350.ms)
                          .fadeIn()
                          .slideY(begin: 0.1, end: 0),
                    ],
                  ],
                ),
              ),
            ),
    );
  }
}

/// Loading Skeleton
class _DashboardSkeleton extends StatelessWidget {
  const _DashboardSkeleton();

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: EdgeInsets.only(
        top: MediaQuery.of(context).padding.top + 60,
        left: 16,
        right: 16,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const AppShimmer(height: 140, radius: 20),
          const SizedBox(height: 32),
          const AppShimmer(height: 20, width: 150),
          const SizedBox(height: 16),
          GridView.count(
            crossAxisCount: 4,
            shrinkWrap: true,
            mainAxisSpacing: 16,
            crossAxisSpacing: 16,
            children: List.generate(4, (_) => const AppShimmer(height: 80, radius: 16)),
          ),
        ],
      ),
    );
  }
}

/// Welcome card with user info
class _WelcomeCard extends StatelessWidget {
  final ProfileModel? profile;
  
  const _WelcomeCard({this.profile});

  @override
  Widget build(BuildContext context) {
    return GradientContainer(
      colors: const [AppColors.primary, AppColors.primaryDark],
      height: 150,
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white.withAlpha(50), width: 2),
            ),
            child: CircleAvatar(
              radius: 32,
              backgroundColor: Colors.white24,
              child: Text(
                (profile != null && profile!.fullName.isNotEmpty ? profile!.fullName[0].toUpperCase() : '?'),
                style: const TextStyle(
                  fontSize: 28,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _getGreeting(),
                  style: TextStyle(
                    color: Colors.white.withAlpha(200),
                    fontSize: 14,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  profile?.fullName.isNotEmpty == true ? profile!.fullName : 'Người dùng',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.black.withAlpha(40),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(_getRoleIcon(profile?.role), size: 14, color: Colors.white),
                      const SizedBox(width: 6),
                      Text(
                        _getRoleLabel(profile?.role),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  String _getGreeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Chào buổi sáng,';
    if (hour < 18) return 'Chào buổi chiều,';
    return 'Chào buổi tối,';
  }

  String _getRoleLabel(UserRole? role) {
    return role?.labelVi ?? 'Người dùng';
  }

  IconData _getRoleIcon(UserRole? role) {
    switch (role) {
      case UserRole.superAdmin: return Icons.shield;
      case UserRole.owner: return Icons.account_balance;
      case UserRole.admin: return Icons.admin_panel_settings;
      case UserRole.staff: return Icons.work;
      case UserRole.teacher: return Icons.school;
      case UserRole.tutor: return Icons.menu_book;
      case UserRole.parent: return Icons.family_restroom;
      case UserRole.student: return Icons.person;
      case null: return Icons.person_outline;
    }
  }
}

/// Quick actions grid
class _QuickActionsGrid extends StatelessWidget {
  final UserRole role;
  
  const _QuickActionsGrid({required this.role});

  @override
  Widget build(BuildContext context) {
    final actions = _getActionsForRole(context, role);

    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 2,
        crossAxisSpacing: 16,
        mainAxisSpacing: 16,
        childAspectRatio: 1.4,
      ),
      itemCount: actions.length,
      itemBuilder: (context, index) {
        final action = actions[index];
        return AppCard(
          onTap: action.onTap,
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: action.color.withAlpha(30),
                  shape: BoxShape.circle,
                ),
                child: Icon(action.icon, size: 28, color: action.color),
              ),
              const SizedBox(height: 12),
              Text(
                action.label,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 14,
                ),
              ),
            ],
          ),
        ).animate(delay: (100 + index * 50).ms).fadeIn().slideY(begin: 0.2, end: 0);
      },
    );
  }

  List<_QuickAction> _getActionsForRole(BuildContext context, UserRole role) {
    // Helper to push route
    void nav(String path) => context.push(path);

    switch (role) {
      case UserRole.superAdmin:
      case UserRole.owner:
      case UserRole.admin:
      case UserRole.staff:
        return [
          _QuickAction(Icons.contact_phone, 'Tiếp nhận', AppColors.success, () => nav('/reception')),
          _QuickAction(Icons.how_to_reg, 'Điểm danh', AppColors.info, () => nav('/attendance')),
          _QuickAction(Icons.grade, 'Điểm số', AppColors.primary, () => nav('/grades')),
          _QuickAction(Icons.account_balance_wallet, 'Học phí', AppColors.warning, () => nav('/finance')),
          _QuickAction(Icons.description_outlined, 'Đơn từ', AppColors.info, () => nav('/requests')),
          _QuickAction(Icons.grid_view_rounded, 'Tất cả tính năng', AppColors.primary, () => nav('/more')),
        ];
      case UserRole.teacher:
      case UserRole.tutor:
        return [
          _QuickAction(Icons.how_to_reg, 'Điểm danh', AppColors.info, () => nav('/attendance')),
          _QuickAction(Icons.grade, 'Nhập điểm', AppColors.primary, () => nav('/grades')),
          _QuickAction(Icons.qr_code_scanner, 'Quét QR', AppColors.warning, () => nav('/qr-scanner')),
          _QuickAction(Icons.menu_book, 'Học kèm', AppColors.success, () => nav('/tutoring')),
          _QuickAction(Icons.schedule, 'Thời khóa biểu', AppColors.info, () => nav('/timetable')),
          _QuickAction(Icons.grid_view_rounded, 'Tất cả tính năng', AppColors.primary, () => nav('/more')),
        ];
      case UserRole.parent:
        return [
          _QuickAction(Icons.account_balance_wallet, 'Học phí & QR', AppColors.warning, () => nav('/finance')),
          _QuickAction(Icons.how_to_reg, 'Điểm danh', AppColors.success, () => nav('/attendance')),
          _QuickAction(Icons.grade, 'Điểm số', AppColors.primary, () => nav('/grades')),
          _QuickAction(Icons.description_outlined, 'Đơn từ', AppColors.info, () => nav('/requests')),
          _QuickAction(Icons.schedule, 'Thời khóa biểu', AppColors.info, () => nav('/timetable')),
          _QuickAction(Icons.grid_view_rounded, 'Tất cả tính năng', AppColors.primary, () => nav('/more')),
        ];
      case UserRole.student:
        return [
          _QuickAction(Icons.grade, 'Xem điểm', AppColors.primary, () => nav('/grades')),
          _QuickAction(Icons.how_to_reg, 'Điểm danh', AppColors.success, () => nav('/attendance')),
          _QuickAction(Icons.schedule, 'Thời khóa biểu', AppColors.info, () => nav('/timetable')),
          _QuickAction(Icons.description_outlined, 'Đơn từ', AppColors.warning, () => nav('/requests')),
          _QuickAction(Icons.bar_chart, 'Báo cáo & QR', AppColors.success, () => nav('/reports')),
          _QuickAction(Icons.grid_view_rounded, 'Tất cả tính năng', AppColors.primary, () => nav('/more')),
        ];
    }
  }
}

class _ParentChildrenSection extends ConsumerWidget {
  const _ParentChildrenSection();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final linksAsync = ref.watch(parentLinksProvider);
    return linksAsync.when(
      data: (links) {
        final approved = links.where((l) => l.isApproved).toList();
        final pending = links.where((l) => l.isPending).toList();
        final rejected = links.where((l) => l.isRejected).toList();

        if (approved.isEmpty && pending.isEmpty && rejected.isEmpty) {
          return AppCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Chưa có học sinh nào được liên kết.',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 6),
                Text(
                  'Nhập mã học sinh do trung tâm cấp để gửi yêu cầu kết nối.',
                  style: TextStyle(fontSize: 13, color: context.textSecondary),
                ),
                const SizedBox(height: 12),
                ElevatedButton.icon(
                  onPressed: () => context.push('/parent/link-student'),
                  icon: const Icon(Icons.person_add_outlined, size: 18),
                  label: const Text('Kết nối học sinh'),
                ),
              ],
            ),
          );
        }

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ...approved.map((child) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          CircleAvatar(
                            backgroundColor: AppColors.primary.withValues(alpha: 0.15),
                            child: Text(
                              child.fullName.isNotEmpty ? child.fullName[0].toUpperCase() : 'H',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                color: AppColors.primary,
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  child.fullName,
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                                ),
                                if (child.studentCode != null)
                                  Text(
                                    'Mã HS: ${child.studentCode}',
                                    style: TextStyle(fontSize: 12, color: context.textSecondary),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          ElevatedButton.icon(
                            onPressed: () {
                              ref.read(selectedChildIdProvider.notifier).state = child.studentId;
                              context.push('/finance');
                            },
                            icon: const Icon(Icons.qr_code_2, size: 16),
                            label: const Text('Học phí & VietQR'),
                          ),
                          OutlinedButton.icon(
                            onPressed: () =>
                                context.push('/students/${child.studentId}/monthly-report'),
                            icon: const Icon(Icons.description_outlined, size: 16),
                            label: const Text('Phiếu liên lạc tháng'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
            ...pending.map((item) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      const Icon(Icons.hourglass_top, color: AppColors.warning),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.fullName,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                            ),
                            Text(
                              '${item.studentCode != null ? 'Mã HS: ${item.studentCode} • ' : ''}Đang chờ trung tâm duyệt',
                              style: const TextStyle(fontSize: 12, color: AppColors.warning),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),
            ...rejected.map((item) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.cancel_outlined, color: AppColors.error),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              item.fullName,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        item.displayReason.isNotEmpty
                            ? 'Bị từ chối: ${item.displayReason}'
                            : 'Yêu cầu kết nối bị từ chối.',
                        style: const TextStyle(fontSize: 12, color: AppColors.error),
                      ),
                      const SizedBox(height: 6),
                      TextButton.icon(
                        onPressed: () => context.push('/parent/link-student'),
                        icon: const Icon(Icons.refresh, size: 16),
                        label: const Text('Gửi lại yêu cầu'),
                        style: TextButton.styleFrom(padding: EdgeInsets.zero),
                      ),
                    ],
                  ),
                ),
              );
            }),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: () => context.push('/parent/link-student'),
                icon: const Icon(Icons.person_add_outlined, size: 18),
                label: Text(
                  approved.isEmpty ? 'Kết nối học sinh' : 'Kết nối thêm học sinh',
                ),
              ),
            ),
          ],
        );
      },
      loading: () => const LinearProgressIndicator(),
      error: (e, _) => AppCard(
        padding: const EdgeInsets.all(14),
        child: Text('Không thể tải danh sách con: $e'),
      ),
    );
  }
}

class _QuickAction {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  _QuickAction(this.icon, this.label, this.color, this.onTap);
}

/// Summary cards based on role - uses real Supabase data
class _SummaryCards extends ConsumerWidget {
  final UserRole role;
  
  const _SummaryCards({required this.role});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final statsAsync = ref.watch(dashboardStatsProvider);
    
    return statsAsync.when(
      data: (stats) {
        if (role == UserRole.student) {
          return Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      title: 'Chuyên cần',
                      value: '${stats.attendanceRate.toStringAsFixed(0)}%',
                      subtitle: 'Tỷ lệ hiện tại',
                      icon: Icons.check_circle,
                      color: AppColors.success,
                      delay: 200,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _StatCard(
                      title: 'Điểm TB',
                      value: stats.averageGrade.toStringAsFixed(1),
                      subtitle: 'Học kỳ này',
                      icon: Icons.grade,
                      color: AppColors.primary,
                      delay: 300,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      title: 'Lớp học',
                      value: '${stats.totalClasses}',
                      subtitle: 'Đang theo học',
                      icon: Icons.class_,
                      color: AppColors.info,
                      delay: 400,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _StatCard(
                      title: 'Sắp tới',
                      value: '${stats.upcomingCount}',
                      subtitle: 'Nhiệm vụ / bài tập',
                      icon: Icons.assignment,
                      color: AppColors.warning,
                      delay: 500,
                    ),
                  ),
                ],
              ),
            ],
          );
        }

        if (role == UserRole.tutor) {
          return Column(
            children: [
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      title: 'Hôm nay',
                      value: '${stats.todayLessons}',
                      subtitle: 'Buổi học kèm',
                      icon: Icons.menu_book,
                      color: AppColors.info,
                      delay: 200,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _StatCard(
                      title: 'Học sinh kèm',
                      value: '${stats.totalStudents}',
                      subtitle: 'Đang phụ trách',
                      icon: Icons.people,
                      color: AppColors.warning,
                      delay: 300,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      title: 'Tổng buổi',
                      value: '${stats.totalSessions}',
                      subtitle: 'Trong lịch dạy',
                      icon: Icons.schedule,
                      color: AppColors.success,
                      delay: 400,
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: _StatCard(
                      title: 'Lớp dạy',
                      value: '${stats.totalClasses}',
                      subtitle: 'Đang hoạt động',
                      icon: Icons.class_,
                      color: AppColors.primary,
                      delay: 500,
                    ),
                  ),
                ],
              ),
            ],
          );
        }

        return Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: _StatCard(
                    title: 'Hôm nay',
                    value: '${stats.todayLessons}',
                    subtitle: role.isManagement ? 'Ca học / điểm danh' : 'Ca dạy hôm nay',
                    icon: Icons.school,
                    color: AppColors.info,
                    delay: 200,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: _StatCard(
                    title: role == UserRole.teacher ? 'Lớp dạy' : 'Chuyên cần',
                    value: role == UserRole.teacher
                        ? '${stats.totalClasses}'
                        : '${stats.attendanceRate.toStringAsFixed(0)}%',
                    subtitle: role == UserRole.teacher ? 'Đang phụ trách' : 'Tháng này',
                    icon: role == UserRole.teacher ? Icons.class_ : Icons.check_circle,
                    color: AppColors.success,
                    delay: 300,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: _StatCard(
                    title: 'Điểm TB',
                    value: stats.averageGrade.toStringAsFixed(1),
                    subtitle: 'Học kỳ này',
                    icon: Icons.grade,
                    color: AppColors.primary,
                    delay: 400,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: _StatCard(
                    title: 'Học sinh',
                    value: '${stats.totalStudents}',
                    subtitle: 'Đang học',
                    icon: Icons.people,
                    color: AppColors.warning,
                    delay: 500,
                  ),
                ),
              ],
            ),
          ],
        );
      },
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (error, _) => Text('Lỗi: $error', style: const TextStyle(color: Colors.red)),
    );
  }
}

class _StatCard extends ConsumerWidget {
  final String title;
  final String value;
  final String subtitle;
  final IconData icon;
  final Color color;
  final int delay;

  const _StatCard({
    required this.title,
    required this.value,
    required this.subtitle,
    required this.icon,
    required this.color,
    required this.delay,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = ref.watch(accentColorProvider);
    
    return GlassContainer(
      padding: const EdgeInsets.all(20),
      showGlow: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: context.textSecondary,
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: color.withAlpha(30),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, size: 18, color: color),
              ),
            ],
          ),
          const SizedBox(height: 12),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              maxLines: 1,
              style: TextStyle(
                fontSize: 28,
                fontWeight: FontWeight.bold,
                color: color,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: palette.primary,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: AppColors.textMuted,
                    fontSize: 12,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    ).animate(delay: delay.ms).fadeIn().slideX(begin: 0.1, end: 0);
  }
}

class _AppUpdateBanner extends ConsumerWidget {
  const _AppUpdateBanner();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final updateInfo = ref.watch(autoUpdateProvider);
    if (updateInfo == null || !updateInfo.hasUpdate) {
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: AppColors.warning.withAlpha(24),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.warning.withAlpha(90)),
        ),
        child: Row(
          children: [
            const Icon(
              Icons.system_update_outlined,
              color: AppColors.warning,
              size: 24,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Có phiên bản mới ${updateInfo.latestTag}',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Tải và cài đè để nhận cải tiến mới nhất.',
                    style: TextStyle(
                      fontSize: 11,
                      color: context.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
            TextButton(
              onPressed: () async {
                final uri = Uri.tryParse(updateInfo.downloadUrl);
                if (uri != null &&
                    await launchUrl(
                      uri,
                      mode: LaunchMode.externalApplication,
                    )) {
                  return;
                }
                await Clipboard.setData(
                  ClipboardData(text: updateInfo.downloadUrl),
                );
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Đã sao chép link tải bản mới nhất'),
                    ),
                  );
                }
              },
              child: const Text('Tải ngay'),
            ),
            IconButton(
              icon: const Icon(Icons.close, size: 18),
              tooltip: 'Ẩn thông báo',
              onPressed: () {
                ref
                    .read(autoUpdateProvider.notifier)
                    .dismiss(updateInfo.latestTag);
              },
            ),
          ],
        ),
      ),
    );
  }
}
