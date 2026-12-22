# Sổ tay Vận hành Thật, Sao lưu & Khôi phục (BH-EDU)

Tài liệu này hướng dẫn quy trình chuẩn bị đưa hệ thống **BH-EDU** (`mwncwhkdimnjovxzhtjm`) vào vận hành thực tế cho trung tâm dạy thêm cấp 2 & cấp 3.

---

## 1. Sao lưu trước khi dọn dữ liệu mẫu hoặc Import chính thức

Luôn tạo bản sao lưu **trước** khi xóa dữ liệu mẫu test hoặc chạy import dữ liệu thật từ `Tong_Hop_HP`.

### Cách 1: Supabase Dashboard (khuyến nghị)
1. Mở **Supabase Dashboard** → Project `bh-edu` (`mwncwhkdimnjovxzhtjm`) → **Database → Backups**.
2. Kiểm tra snapshot tự động gần nhất hoặc tạo **Manual Backup** trước giờ cắt chuyển.

### Cách 2: Supabase CLI trên máy quản trị
Chạy từ thư mục gốc `E:\TTGDBH\BH-EDU` (cần mật khẩu DB hoặc chuỗi kết nối trực tiếp khi dump dữ liệu):

```powershell
# 1. Kiểm tra liên kết project và schema lint
npx.cmd supabase db lint --remote --level warning
npx.cmd supabase db push --dry-run --remote

# 2. Sao lưu schema và dữ liệu public ra file cục bộ (đặt trong thư mục ngoài git)
New-Item -ItemType Directory -Force C:\bh-edu-backups | Out-Null
npx.cmd supabase db dump --linked -f C:\bh-edu-backups\schema_$(Get-Date -Format 'yyyyMMdd_HHmm').sql
npx.cmd supabase db dump --linked --data-only -f C:\bh-edu-backups\data_$(Get-Date -Format 'yyyyMMdd_HHmm').sql
```

### Cách 3 (Windows không cài Docker): Script sao lưu JSON kèm kiểm tra SHA-256
Chạy từ thư mục `E:\TTGDBH\BH-EDU\web`. Script tự động phân trang `1.000` dòng/lượt cho toàn bộ bảng vận hành, từ chối ghi vào trong thư mục Git và kiểm tra lại mã băm `SHA-256` sau khi ghi đĩa:

```powershell
Set-Location E:\TTGDBH\BH-EDU\web
npx.cmd tsx scripts/backup-production-snapshot.ts
# Hoặc chỉ định thư mục ngoài repo:
npx.cmd tsx scripts/backup-production-snapshot.ts --out-dir=C:\bh-edu-backups\truoc_chot_thang_01
```

Mỗi lần chạy sinh ra 3 file tại `C:\bh-edu-backups\snapshot_YYYYMMDD_HHmmss\`:
- `snapshot.json` — toàn bộ bản ghi các bảng nghiệp vụ.
- `snapshot.json.sha256` — mã kiểm tra toàn vẹn.
- `manifest.json` — thống kê số dòng theo bảng, vai trò và tổng công nợ (không chứa thông tin cá nhân).

> Lưu ý: Không lưu file dump chứa dữ liệu học sinh/phụ huynh vào trong thư mục repository Git.

### Mốc dữ liệu chuẩn sau import toàn bộ 58 lớp hoạt động
- **58 lớp hoạt động** (đã bỏ qua 2 lớp `Ngừng sử dụng`: `8T3`, `9T7`).
- **467 học sinh** (`144` học nhiều lớp: `118` học 2 lớp, `26` học 3+ lớp).
- **14 giáo viên**, **392 phụ huynh / 425 liên kết đã duyệt**, **644 ghi danh**, **128 tiết thời khóa biểu**.
- **1.481 hóa đơn hiệu lực** (`23` hóa đơn hủy `[KT17]` giữ lịch sử; `1.680.985.000 đ` phải thu, `1.608.950.000 đ` đã thu, `72.035.000 đ` công nợ mở trên **68** hóa đơn — riêng `12/2026` là **50** / `53.235.000 đ`).
- **58 đơn giá chuẩn (`class_tuition_rates`)** và **2 mức giảm giá cố định 50%** (`HS20260124`: lớp `9E2`, `9T1`).
- **Đối chiếu `Tong_Hop_HP` (sau đồng bộ `[KT17]`)**: khớp 100% (`0` sai lệch trên toàn bộ `169` cặp lớp × tháng).

---

## 2. Dọn dữ liệu mẫu test trước khi Import thật (tùy chọn)

Khi xác nhận toàn bộ học sinh, phụ huynh, lớp học, lịch học và điểm danh hiện tại chỉ là mẫu test:

```powershell
Set-Location E:\TTGDBH\BH-EDU\web

# Bước 1: Chạy Dry-Run để rà soát danh sách sẽ xóa và các tài khoản được giữ lại
npx.cmd tsx scripts/cleanup-sample-data.ts --exclude-emails=trucctt@bhedu.vn,duongd@bhedu.vn

# Bước 2: Chỉ chạy --confirm khi đã có bản backup và được Chủ trung tâm/Quản trị viên đồng ý
npx.cmd tsx scripts/cleanup-sample-data.ts --exclude-emails=trucctt@bhedu.vn,duongd@bhedu.vn --confirm
```

Script tự động bảo vệ tài khoản `owner`, `super_admin`, `admin`, `staff` cùng dữ liệu cấu hình (`subjects`, `academic_years`, `semesters`, `settings`, `permissions`, `role_permissions`).

---

## 3. Quy trình Pilot, Bàn giao Tài khoản & Đối chiếu song song

Không chuyển cắt hoàn toàn ngay trong ngày đầu:

1. **Import Pilot 1–2 lớp** tại `/dashboard/admin/import/tong-hop`:
   - Tải lên file `.xlsx` xuất từ Google Sheet `Tong_Hop_HP` (hoặc dán URL Google Sheet công khai).
   - Nhập mã 1–2 lớp thử nghiệm vào ô lọc (ví dụ `12L1, 10T1`).
   - Bấm **Xem trước (Dry-Run)** để kiểm tra lỗi dòng, cảnh báo SĐT, cảnh báo trùng học sinh và tab **Hóa đơn & Công nợ**.
   - Nếu cần đưa kèm khoản phải thu/công nợ đã chốt từ `PROD LẬP HỌC PHÍ` & `PROD THU TIỀN`, tick tùy chọn **Nhập kèm hóa đơn & công nợ mới**, sau đó bấm **Chạy Import Pilot**.
   - Ghi lại **Batch ID** để truy vết.
2. **Bàn giao tài khoản & đổi mật khẩu lần đầu**:
   - Toàn bộ tài khoản thật đã được gắn `user_id` an toàn; không gửi mật khẩu mặc định qua chat nhóm.
   - Chủ trung tâm/Quản trị viên cấp lại mật khẩu hoặc gửi link mời theo từng người tại `/dashboard/users`, hoặc hướng dẫn người dùng tự đặt lại tại `/forgot-password`.
   - Với phụ huynh và học sinh, nên kích hoạt dần theo từng lớp pilot trước khi mở rộng toàn trung tâm.
3. **Checklist chạy song song 1–2 chu kỳ thu học phí**:
   - [ ] Chụp bản sao lưu đầu kỳ bằng `scripts/backup-production-snapshot.ts` (hoặc Supabase Dashboard).
   - [ ] Đối chiếu tổng phải thu, đã thu, còn nợ theo từng lớp/từng tháng giữa `/dashboard/admin/finance` và `Tong_Hop_HP`.
   - [ ] Kiểm tra kỹ học sinh học 2–3 lớp khi thu tiền và phân bổ vào nhiều hóa đơn.
   - [ ] Đối soát sao kê ngân hàng tối thiểu 1 chu kỳ không còn giao dịch lệch.
   - [ ] Chỉ ngừng cập nhật file Excel/Sheet cũ sau khi số liệu 1–2 chu kỳ khớp hoàn toàn và đội ngũ lễ tân/giáo viên thao tác ổn định.

---

## 4. Hướng dẫn Khôi phục (Recovery / Rollback)

### Trường hợp A: Rollback một đợt Import `Tong_Hop`
1. Mở `/dashboard/admin/import/tong-hop` → mục **3. Lịch sử Batch Import & Rollback**.
2. Tìm đúng **Batch ID** cần hoàn tác → bấm **Rollback**.
   - Hệ thống tự động xóa theo thứ tự ngược khóa ngoại các bản ghi **mới tạo trong batch đó** (`invoices`/`student_accounts` delta → `enrollments` → `timetable_slots` → `parent_student_links` → `classes` → `profiles`/`auth.users`) và giữ nguyên dữ liệu đã có từ trước.
   - Nếu lớp/hóa đơn thuộc batch đã phát sinh phân bổ thanh toán, điểm danh hoặc điểm số mới, hệ thống sẽ chặn rollback tự động để tránh mất dữ liệu phát sinh.

### Trường hợp B: Khôi phục toàn bộ cơ sở dữ liệu sau sự cố nghiêm trọng
1. Tạm khóa truy cập/tạm ngừng nhập liệu mới trên ứng dụng.
2. Khôi phục từ **Supabase Dashboard → Database → Backups → Restore** (chọn snapshot trước thời điểm sự cố), hoặc nạp lại bản dump đã sao lưu ở Mục 1 qua `psql`.
3. Kiểm tra lại trạng thái sau khôi phục:
   - `npx.cmd supabase db lint --remote --level warning`
   - `npx.cmd tsx scripts/verify-rls-live.ts` (khi có dữ liệu học sinh/phụ huynh/giáo viên để kiểm thử chéo).

---

## 5. Theo dõi lỗi Ứng dụng & Database

- **Kiểm tra sức khỏe nhanh**:
  - Public liveness: `GET /api/health` (`status: "ok"`).
  - Chi tiết DB (yêu cầu quyền `system.settings`): `GET /api/admin/system/health` hoặc `/dashboard/admin/health`.
- **Nhật ký thao tác & lỗi nghiệp vụ**:
  - Xem nhật ký hệ thống tại `/dashboard/admin/audit` (hoặc `/api/admin/audit-logs`) để truy vết các thao tác sửa học phí, hủy hóa đơn, hoàn tiền, phân quyền, import.
- **Kiểm tra định kỳ trước mỗi lần deploy**:
  ```powershell
  Set-Location E:\TTGDBH\BH-EDU\web
  npm.cmd run typecheck
  npm.cmd run lint
  npm.cmd test -- --runInBand
  npm.cmd run security:audit
  ```
- **Kiểm thử phân quyền RLS trực tiếp trên Supabase**:
  ```powershell
  Set-Location E:\TTGDBH\BH-EDU\web
  npx.cmd tsx scripts/verify-rls-live.ts
  ```
