# Hướng dẫn Sử dụng Nhanh Theo Từng Vai Trò (BH-EDU)

Tài liệu hướng dẫn thao tác cốt lõi hằng ngày cho các vai trò tại trung tâm.

### Đăng nhập & bảo mật tài khoản lần đầu
- Truy cập `/login` bằng email do trung tâm cấp. Nếu chưa có mật khẩu hoặc quên mật khẩu, chọn `/forgot-password` để nhận liên kết đặt lại an toàn.
- Khi dùng thiết bị chung tại quầy lễ tân hoặc phòng giáo viên, luôn **Đăng xuất** sau khi hoàn tất ca làm việc.

---

## 1. Chủ trung tâm (Owner)
- **Mục tiêu chính**: Theo dõi doanh thu, công nợ, tỷ lệ đi học và kiểm soát phân quyền/bảo mật.
- **Các màn hình chính**:
  - **Tổng quan**: `/dashboard` — xem nhanh số lượng học sinh, lớp đang hoạt động, tình hình học phí.
  - **Tài chính**: `/dashboard/admin/finance` — theo dõi công nợ theo lớp/tháng, rà soát giao dịch đối soát ngân hàng, kiểm soát hoàn tiền và hủy hóa đơn.
  - **Nhật ký hệ thống**: `/dashboard/admin/audit` — theo dõi các thay đổi quan trọng (sửa học phí, phân quyền, import dữ liệu).
  - **Báo cáo**: `/dashboard/reports` — xuất báo cáo chuyên cần và học tập theo phạm vi lớp/tháng.

---

## 2. Quản trị viên (Admin / Super Admin)
- **Mục tiêu chính**: Cấu hình năm học, học kỳ, môn học, tài khoản và vận hành quy trình import dữ liệu.
- **Các việc thường làm**:
  - **Cấu hình học vụ & tài nguyên**: `/dashboard/settings` (năm học, học kỳ, phòng học, ca học, cơ sở, thang điểm).
  - **Quản lý người dùng & phân quyền**: `/dashboard/users`, `/dashboard/admin/permissions`.
  - **Quản lý ghi danh & lớp học**: `/dashboard/classes`, `/dashboard/admin/enrollments`.
  - **Import thử & đối chiếu `Tong_Hop_HP`**: `/dashboard/admin/import/tong-hop` (luôn chạy Dry-Run xem trước và lọc pilot trước khi ghi chính thức).
  - **Kiểm tra sức khỏe hệ thống**: `/dashboard/admin/health`.

---

## 3. Nhân viên lễ tân / Vận hành (Staff)
- **Mục tiêu chính**: Tiếp nhận học sinh mới, xếp lớp/học kèm, thu học phí theo từng lớp và đối soát sao kê.
- **Luồng thao tác hằng ngày**:
  1. **Tiếp nhận & hồ sơ học sinh**: `/dashboard/admin/reception` và `/dashboard/students` — tạo mới học sinh, kiểm tra trùng SĐT/mã học sinh, cập nhật trạng thái học.
  2. **Xếp lớp, chuyển lớp, nghỉ học & học lại**: `/dashboard/admin/enrollments` — ghi danh đúng lớp theo ngày hiệu lực; một học sinh có thể học nhiều lớp cùng lúc.
  3. **Xếp lịch học & học kèm**: `/dashboard/timetable` và `/dashboard/tutoring`.
  4. **Thu học phí theo từng lớp**: `/dashboard/admin/finance` — lập khoản thu theo tháng/lớp, áp dụng giảm giá (nếu có), ghi nhận thanh toán và phân bổ đúng vào hóa đơn của từng lớp; đối soát giao dịch chuyển khoản ngân hàng.
  5. **Gửi thông báo & xử lý đơn từ**: `/dashboard/admin/announcements` và `/dashboard/requests`.

---

## 4. Giáo viên (Teacher)
- **Mục tiêu chính**: Theo dõi lớp được phân công, điểm danh buổi học và nhập điểm cho học sinh.
- **Các màn hình chính**:
  - **Tổng quan & lớp phụ trách**: `/dashboard`, `/dashboard/teacher/classes`, `/dashboard/classes`, `/dashboard/my-schedule`.
  - **Điểm danh**: `/dashboard/attendance/mark` — chọn đúng lớp và ngày học để ghi nhận có mặt / vắng / đi trễ / có phép.
  - **Nhập điểm**: `/dashboard/grades/entry` — nhập và cập nhật các cột điểm của lớp mình phụ trách.
- **Lưu ý bảo mật**: Giáo viên chỉ xem và thao tác trên các lớp được phân công; không xem dữ liệu tài chính học phí của học sinh.

---

## 5. Phụ huynh (Parent)
- **Mục tiêu chính**: Theo dõi lịch học, chuyên cần, kết quả học tập của con đã liên kết.
- **Các màn hình chính**:
  - **Cổng phụ huynh**: `/dashboard/parent` — chọn đúng hồ sơ con để xem lịch học, tình hình đi học và điểm số.
  - **Thông báo & gửi yêu cầu**: `/dashboard/notifications`, `/dashboard/requests` (xin phép nghỉ học / phản hồi với trung tâm).
- **Lưu ý**: Phụ huynh chỉ xem được dữ liệu của những học sinh đã được trung tâm phê duyệt liên kết.

---

## 6. Học sinh (Student)
- **Mục tiêu chính**: Xem thời khóa biểu cá nhân, kết quả điểm danh, điểm số và gửi đơn xin phép khi cần.
- **Các màn hình chính**:
  - **Trang cá nhân học tập**: `/dashboard`, `/dashboard/my-schedule`.
  - **Điểm danh & bảng điểm cá nhân**: `/dashboard/attendance`, `/dashboard/grades` (liên kết thẳng tới bảng điểm cá nhân).
  - **Gửi đơn xin phép**: `/dashboard/requests`.
- **Lưu ý**: Học sinh chỉ xem được dữ liệu học tập của chính mình.
