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

> Lưu ý: Không lưu file dump chứa dữ liệu học sinh/phụ huynh vào trong thư mục repository Git.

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

## 3. Quy trình Pilot & Đối chiếu song song

Không chuyển cắt hoàn toàn ngay trong ngày đầu:

1. **Import Pilot 1–2 lớp** tại `/dashboard/admin/import/tong-hop`:
   - Tải lên file `.xlsx` xuất từ Google Sheet `Tong_Hop_HP` (hoặc dán URL Google Sheet công khai).
   - Nhập mã 1–2 lớp thử nghiệm vào ô lọc (ví dụ `12L1, 10T1`).
   - Bấm **Xem trước (Dry-Run)** để kiểm tra lỗi dòng, cảnh báo SĐT, cảnh báo trùng học sinh và tab **Hóa đơn & Công nợ**.
   - Nếu cần đưa kèm khoản phải thu/công nợ đã chốt từ `PROD LẬP HỌC PHÍ` & `PROD THU TIỀN`, tick tùy chọn **Nhập kèm hóa đơn & công nợ mới**, sau đó bấm **Chạy Import Pilot**.
   - Ghi lại **Batch ID** để truy vết.
2. **Chạy song song 1–2 chu kỳ thu học phí**:
   - Đối chiếu tổng phải thu, đã thu, còn nợ theo từng lớp/từng học sinh giữa màn hình `/dashboard/admin/finance` và file `Tong_Hop_HP`.
   - Chỉ ngừng cập nhật file Excel/Sheet cũ sau khi số liệu 1–2 chu kỳ khớp hoàn toàn và đội ngũ lễ tân/giáo viên thao tác ổn định.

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
