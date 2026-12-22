# Sổ tay Chạy Pilot Nội bộ Song song (BH-EDU)

- **Địa chỉ vận hành chính thức**: https://bhedu.vercel.app (Function region: Singapore `sin1`)
- **Mốc dữ liệu đầu kỳ**: **58 lớp hoạt động**, **467 học sinh** (`144` học sinh học nhiều lớp), **644 ghi danh**, **128 tiết thời khóa biểu**, **1.481 hóa đơn hiệu lực** (`23` hóa đơn hủy `[KT17]` giữ lịch sử; `1.680.985.000 đ` phải thu / `1.608.950.000 đ` đã thu / `72.035.000 đ` công nợ mở trên **68** hóa đơn — riêng `12/2026` là **50** hóa đơn / `53.235.000 đ`), **58 đơn giá chuẩn (`class_tuition_rates`)**, **2 mức giảm giá cố định 50%** (`HS20260124`).
- **Bản sao lưu chuẩn đầu kỳ**: lưu ngoài Git tại `C:\bh-edu-backups\snapshot_20261222_122124\snapshot.json` (có kiểm tra `SHA-256`).

---

## 1. Nhóm Pilot đề xuất

| Vai trò | Tài khoản | Mục tiêu kiểm chứng |
| --- | --- | --- |
| Chủ trung tâm | `owner@bhedu.vn` | Theo dõi doanh thu, công nợ, nhật ký `/dashboard/admin/audit` |
| Quản trị viên | `thutna@bhedu.vn` / `admin@bhedu.vn` | Quản lý tài khoản, phân quyền, cấu hình lớp/năm học |
| Lễ tân / Vận hành | `staff@bhedu.vn` *(nên đổi tên thật hoặc tạo tài khoản riêng từng người)* | Tiếp nhận học sinh, ghi danh/chuyển lớp, thu học phí đa lớp, đối soát sao kê |
| Giáo viên Pilot 1 | **Cô Dung** (`dungc@teacher.bhedu.vn`) | Lớp `9T1` (có `HS20260124` giảm 50% và nhiều học sinh học 2–3 lớp) |
| Giáo viên Pilot 2 | **Cô Như** (`nhuc@teacher.bhedu.vn`) | Lớp `9E2` (trùng `HS20260124` với Cô Dung để kiểm tra tách hóa đơn theo lớp) |
| Giáo viên Pilot 3 | **Cô Nguyệt** (`nguyetc@teacher.bhedu.vn`) hoặc **Thầy Đương** (`duongt@teacher.bhedu.vn`) | Kiểm tra lớp 2 buổi `1.000.000 đ` (`12L1`) hoặc lớp 2 buổi × 2h15 `1.400.000 đ` (`12T3`) |

---

## 2. Bàn giao tài khoản an toàn

Hiện các tài khoản `@bhedu.vn` và `@teacher.bhedu.vn` chưa gắn email cá nhân (`personal_email`), nên chưa tự dùng `/forgot-password` để nhận thư ngoài được.

1. Quản trị viên đăng nhập `https://bhedu.vercel.app/dashboard/users`.
2. Chọn từng người trong nhóm Pilot → bấm **Đặt lại mật khẩu** (tắt tùy chọn gửi email tự động).
3. Gửi mật khẩu tạm riêng từng người (không gửi chung trong nhóm chat).
4. Hướng dẫn người dùng đăng nhập tại `https://bhedu.vercel.app/login` → vào **`/dashboard/profile` (tab Bảo mật)** để tự đổi mật khẩu mới.
5. Nếu muốn kích hoạt `/forgot-password` bằng email ngoài, cập nhật thêm `personal_email` cho từng nhân sự/giáo viên.

---

## 3. Checklist theo từng giai đoạn

### Ngày 0 — Trước khi bắt đầu
- [ ] Xác nhận bản sao lưu đầu kỳ mới nhất bằng `npx.cmd tsx scripts/backup-production-snapshot.ts` (lưu ngoài Git).
- [ ] Hoàn tất bàn giao mật khẩu tạm và xác nhận mọi thành viên Pilot đăng nhập được trên cả máy tính và điện thoại.
- [ ] Đã đồng bộ xong 28 hóa đơn điều chỉnh/hủy `[KT17]` từ `PROD KẾ TOÁN VẬN HÀNH` (bao gồm 2 hóa đơn tháng `11/2026` giảm 50% của `HS20260124` — đã đóng đủ `0 đ` nợ).

### Tuần 1 — Vận hành học vụ hằng ngày
- [ ] Giáo viên Pilot mở `/dashboard/teacher/classes`, kiểm tra đúng danh sách lớp và học sinh.
- [ ] Giáo viên **điểm danh thật** tại `/dashboard/attendance/mark` cho các buổi dạy trong tuần.
- [ ] Giáo viên **nhập điểm** thử/thật tại `/dashboard/grades/entry` (lớp mình phụ trách).
- [ ] Lễ tân xử lý hồ sơ học sinh mới tại `/dashboard/admin/reception` và thao tác ghi danh/chuyển lớp/nghỉ học tại `/dashboard/admin/enrollments`.

### Đầu chu kỳ tháng mới — Thu học phí & đối soát song song
- [ ] Vẫn cập nhật song song Google Sheet `Tong_Hop_HP` trong suốt giai đoạn Pilot.
- [ ] Lễ tân lập hóa đơn tháng mới cho các lớp Pilot tại `/dashboard/admin/finance` và kiểm tra:
  - Lớp 2 buổi/tuần tự điền **`1.000.000 đ`** (riêng `12T3` là **`1.400.000 đ`**).
  - Lớp 3 buổi/tuần tự điền **`1.400.000 đ`**.
  - Học sinh `HS20260124` tự giảm **`50%`** (`500.000 đ` ở `9E2`, `700.000 đ` ở `9T1`).
- [ ] Thu thử học phí của **học sinh học 2–3 lớp**, đảm bảo tiền phân bổ đúng từng hóa đơn lớp và không lẫn sang lớp khác.
- [ ] Đối soát sao kê ngân hàng trên tab **Đối soát ngân hàng**, xác nhận không bị trùng giao dịch.
- [ ] Chủ trung tâm kiểm tra tổng công nợ theo lớp/tháng và xem lại `/dashboard/admin/audit`.

### Cuối chu kỳ — Đối chiếu & quyết định mở rộng
Chạy lệnh đối chiếu chỉ đọc từ `E:\TTGDBH\BH-EDU\web`:

```powershell
# Đối chiếu toàn bộ 58 lớp hoạt động
npx.cmd tsx scripts/reconcile-tong-hop.ts --file="C:\duong-dan\Tong_Hop_HP.xlsx"

# Hoặc đối chiếu riêng nhóm lớp Pilot / tháng cụ thể (luôn bọc ngoặc kép trên PowerShell vì mã lớp như 9E2 dễ bị hiểu thành số 900)
npx.cmd tsx scripts/reconcile-tong-hop.ts --file="C:\duong-dan\Tong_Hop_HP.xlsx" --classes="9T1,9E2,12L1" --month=2027-01
```

- [ ] Kết quả lệnh trả **`0` sai lệch** trên toàn bộ cặp lớp × tháng và **`0` hóa đơn trùng**.
- [ ] Đạt ổn định **1–2 chu kỳ thu học phí** → mở rộng cho toàn bộ **14 giáo viên**.
- [ ] Sau khi đội ngũ giáo viên vận hành ổn → mở dần cổng **Phụ huynh & Học sinh** theo từng cụm lớp (tránh mở đồng loạt >850 tài khoản trong 1 ngày).
- [ ] Chỉ ngừng nhập tay trên `Tong_Hop_HP` sau khi Chủ trung tâm chốt đối chiếu ổn định và đã chụp bản sao lưu cuối kỳ.
