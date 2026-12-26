/// Role-based In-App User Guide Screen (Hướng dẫn sử dụng)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/ui/ui_components.dart';
import '../../shared/providers/auth_provider.dart';

class HelpGuideScreen extends ConsumerWidget {
  const HelpGuideScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(authNotifierProvider).value?.role ?? UserRole.student;
    final steps = _stepsForRole(role);

    return Scaffold(
      appBar: AppBar(title: const Text('Hướng dẫn sử dụng')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          AppCard(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Vai trò: ${role.labelVi}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Bắt đầu nhanh trên BH-EDU',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Bấm vào từng bước bên dưới để mở thẳng màn hình tương ứng.',
                  style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          ...steps.asMap().entries.map((entry) {
            final idx = entry.key + 1;
            final step = entry.value;
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: AppCard(
                onTap: () => context.push(step.$3),
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 16,
                      backgroundColor: AppColors.primary.withValues(alpha: 0.15),
                      child: Text(
                        '$idx',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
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
                            step.$1,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            step.$2,
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(Icons.chevron_right),
                  ],
                ),
              ),
            );
          }),
        ],
      ),
    );
  }

  List<(String, String, String)> _stepsForRole(UserRole role) {
    if (role.isManagement) {
      return const [
        ('Tiếp nhận & tra cứu học sinh', 'Tìm nhanh hồ sơ, lớp đang học và công nợ', '/reception'),
        ('Quản lý Tài chính & VietQR', 'Xem doanh thu, thu tiền, cài VietQR, báo cáo lớp/GV', '/finance'),
        ('Đăng ký & Chuyển lớp', 'Xếp lớp chính khóa, học kèm hoặc nghỉ học', '/enrollments'),
        ('Duyệt kết nối Phụ huynh', 'Xác nhận liên kết tài khoản phụ huynh với con', '/parent-links'),
        ('Quản lý Người dùng & Bảng tin', 'Cấp mật khẩu tạm và đăng thông báo trung tâm', '/users'),
      ];
    }
    if (role.isTeaching) {
      return const [
        ('Xem danh sách lớp dạy', 'Kiểm tra sĩ số và thông tin học sinh trong lớp', '/classes'),
        ('Điểm danh buổi học', 'Đánh dấu có mặt, đi muộn, vắng phép/không phép', '/attendance'),
        ('Nhập điểm kiểm tra', 'Vào điểm Giữa kỳ, Cuối kỳ nhanh gọn', '/grades'),
        ('Xem lịch dạy hằng tuần', 'Theo dõi khung giờ các buổi dạy', '/timetable'),
      ];
    }
    if (role == UserRole.parent) {
      return const [
        ('Xem học phí & quét VietQR', 'Chọn từng con, xem hóa đơn tách lớp và quét mã QR', '/finance'),
        ('Theo dõi lịch học của con', 'Xem lịch học các lớp trong tuần', '/timetable'),
        ('Xem thông báo từ trung tâm', 'Nhận thông báo nhắc học phí và lịch học', '/notifications'),
        ('Đổi mật khẩu tài khoản', 'Bảo mật tài khoản sau lần đăng nhập đầu tiên', '/settings'),
      ];
    }
    return const [
      ('Xem thời khóa biểu tuần', 'Kiểm tra giờ học và phòng học các lớp', '/timetable'),
      ('Tra cứu điểm kiểm tra', 'Xem kết quả học tập từng môn', '/grades'),
      ('Xem thông báo trung tâm', 'Cập nhật tin tức mới nhất từ giáo viên', '/notifications'),
      ('Cài đặt giao diện & bảo mật', 'Chuyển chế độ Sáng/Tối và đổi mật khẩu', '/settings'),
    ];
  }
}
