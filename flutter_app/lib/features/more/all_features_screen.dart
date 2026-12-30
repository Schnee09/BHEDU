/// All Features Hub - categorized navigation matching the Web sidebar
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../shared/providers/auth_provider.dart';

class AllFeaturesScreen extends ConsumerWidget {
  const AllFeaturesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    final role = profile?.role ?? UserRole.student;
    final isManagement = role.isManagement;
    final isAdminOrOwner =
        role == UserRole.admin || role == UserRole.owner || role == UserRole.superAdmin;
    final isTeaching = role.isTeaching;
    final isParent = role == UserRole.parent;
    final canSearch = isManagement || role == UserRole.teacher;

    final sections = <_FeatureSection>[
      _FeatureSection(
        title: 'Học vụ & Giảng dạy',
        items: [
          _FeatureItem(Icons.how_to_reg, 'Điểm danh', 'Theo dõi & điểm danh lớp học', AppColors.success, '/attendance'),
          if (isManagement || isTeaching)
            _FeatureItem(Icons.qr_code_scanner, 'Quét mã QR', 'Điểm danh nhanh bằng camera', AppColors.primary, '/qr-scanner'),
          _FeatureItem(Icons.grade, 'Điểm số', 'Bảng điểm & nhập điểm HK1/HK2', AppColors.info, '/grades'),
          if (isManagement || isTeaching)
            _FeatureItem(Icons.class_, isTeaching ? 'Lớp dạy' : 'Lớp học', 'Danh sách & chi tiết lớp học', AppColors.primary, '/classes'),
          if (isManagement) ...[
            _FeatureItem(Icons.people, 'Học sinh', 'Hồ sơ & ghi chú học sinh', AppColors.student, '/students'),
            _FeatureItem(Icons.contact_phone, 'Tiếp nhận', 'Tiếp nhận & tư vấn nhanh', AppColors.success, '/reception'),
            _FeatureItem(Icons.assignment_ind, 'Ghi danh', 'Xếp lớp & lịch sử ghi danh', AppColors.info, '/enrollments'),
          ],
          if (isManagement || isTeaching)
            _FeatureItem(Icons.menu_book, 'Học kèm', 'Lịch & quản lý học kèm 1-1', AppColors.warning, '/tutoring'),
          _FeatureItem(Icons.schedule, 'Thời khóa biểu', 'Lịch học/dạy theo tuần', AppColors.info, '/timetable'),
          _FeatureItem(Icons.calendar_month, 'Lịch chuyên cần', 'Xem sự kiện theo tháng', AppColors.primary, '/calendar'),
          _FeatureItem(Icons.bar_chart, 'Báo cáo', 'Thống kê điểm danh & điểm số', AppColors.success, '/reports'),
        ],
      ),
      if (isManagement || isParent)
        _FeatureSection(
          title: 'Tài chính & Học phí',
          items: [
            _FeatureItem(Icons.account_balance_wallet, 'Học phí & VietQR', isParent ? 'Xem & thanh toán học phí' : 'Quản lý hóa đơn & phiếu thu', AppColors.warning, '/finance'),
            if (isManagement)
              _FeatureItem(Icons.grid_on, 'Biểu phí học phí', 'Theo dõi đóng phí theo tháng', AppColors.info, '/tuition-matrix'),
          ],
        ),
      _FeatureSection(
        title: 'Liên lạc & Tiện ích',
        items: [
          if (canSearch)
            _FeatureItem(Icons.search, 'Tìm kiếm', 'Tìm nhanh học sinh & lớp học', AppColors.primary, '/search'),
          _FeatureItem(Icons.description_outlined, 'Đơn từ trực tuyến', 'Xin nghỉ, học bù, chuyển lớp', AppColors.info, '/requests'),
          _FeatureItem(Icons.notifications_outlined, 'Thông báo', 'Thông báo cá nhân & nhắc phí', AppColors.warning, '/notifications'),
          if (isManagement)
            _FeatureItem(Icons.campaign_outlined, 'Bảng tin', 'Quản lý thông báo trung tâm', AppColors.success, '/announcements'),
          _FeatureItem(Icons.help_outline, 'Hướng dẫn', 'Hướng dẫn sử dụng theo vai trò', AppColors.primary, '/help'),
          _FeatureItem(Icons.person_outline, 'Hồ sơ cá nhân', 'Thông tin & đổi mật khẩu', AppColors.student, '/profile'),
          _FeatureItem(Icons.settings_outlined, 'Cài đặt', 'Giao diện sáng/tối & tùy chỉnh', AppColors.textMuted, '/settings'),
        ],
      ),
      if (isManagement)
        _FeatureSection(
          title: 'Danh mục & Quản trị',
          items: [
            _FeatureItem(Icons.school_outlined, 'Giáo viên', 'Danh bạ giáo viên đứng lớp', AppColors.teacher, '/teachers'),
            _FeatureItem(Icons.psychology_outlined, 'Gia sư / Học kèm', 'Danh bạ gia sư trung tâm', AppColors.warning, '/tutors'),
            _FeatureItem(Icons.book_outlined, 'Môn học', 'Danh mục môn học đang dạy', AppColors.info, '/subjects'),
            _FeatureItem(Icons.date_range_outlined, 'Năm học & Học kỳ', 'Cấu hình năm học, học kỳ', AppColors.primary, '/academic-years'),
            _FeatureItem(Icons.tune_outlined, 'Khung điểm', 'Cấu hình thang xếp loại điểm', AppColors.success, '/grading-scales'),
            _FeatureItem(Icons.family_restroom_outlined, 'Duyệt phụ huynh', 'Liên kết phụ huynh - học sinh', AppColors.success, '/parent-links'),
            if (isAdminOrOwner) ...[
              _FeatureItem(Icons.manage_accounts_outlined, 'Người dùng', 'Quản lý tài khoản hệ thống', AppColors.admin, '/users'),
              _FeatureItem(Icons.mail_outline, 'Lời mời tài khoản', 'Tạo & quản lý link mời', AppColors.info, '/invitations'),
              _FeatureItem(Icons.security_outlined, 'Phân quyền', 'Ghi đè quyền theo vai trò', AppColors.error, '/permissions'),
              _FeatureItem(Icons.history_outlined, 'Nhật ký hệ thống', 'Theo dõi thao tác quản trị', AppColors.textMuted, '/audit'),
              _FeatureItem(Icons.monitor_heart_outlined, 'Sức khỏe hệ thống', 'Trạng thái DB & kết nối máy chủ', AppColors.success, '/system-health'),
            ],
          ],
        ),
    ];

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Tất cả tính năng'),
      ),
      body: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 28),
        itemCount: sections.length,
        separatorBuilder: (_, __) => const SizedBox(height: 20),
        itemBuilder: (context, sectionIndex) {
          final section = sections[sectionIndex];
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(left: 4, bottom: 10),
                child: Text(
                  section.title,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: context.textPrimary,
                  ),
                ),
              ),
              Container(
                decoration: BoxDecoration(
                  color: context.surfaceCard,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: context.borderSubtle),
                ),
                child: ListView.separated(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: section.items.length,
                  separatorBuilder: (_, __) => Divider(
                    height: 1,
                    indent: 64,
                    color: context.borderSubtle,
                  ),
                  itemBuilder: (context, idx) {
                    final item = section.items[idx];
                    return ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
                      leading: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: item.color.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(item.icon, color: item.color, size: 22),
                      ),
                      title: Text(
                        item.label,
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 14,
                          color: context.textPrimary,
                        ),
                      ),
                      subtitle: Text(
                        item.subtitle,
                        style: TextStyle(
                          fontSize: 12,
                          color: context.textSecondary,
                        ),
                      ),
                      trailing: Icon(
                        Icons.chevron_right,
                        size: 20,
                        color: context.textSecondary,
                      ),
                      onTap: () => context.push(item.route),
                    );
                  },
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _FeatureSection {
  final String title;
  final List<_FeatureItem> items;

  const _FeatureSection({required this.title, required this.items});
}

class _FeatureItem {
  final IconData icon;
  final String label;
  final String subtitle;
  final Color color;
  final String route;

  const _FeatureItem(this.icon, this.label, this.subtitle, this.color, this.route);
}
