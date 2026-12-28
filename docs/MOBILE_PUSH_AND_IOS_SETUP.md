# Hướng dẫn kích hoạt Firebase Push & iOS TestFlight cho BH-EDU

Project Firebase **`bh-edu-mobile`** (`com.bhedu.bh_edu` / `com.bhedu.bhEdu`) cùng toàn bộ mã nguồn **Firebase Cloud Messaging (FCM)** trên Flutter và Backend đã được tích hợp sẵn theo dạng an toàn (không commit file cấu hình lên repo public).

---

## 1. Hoàn tất 3 thao tác bảo mật cuối để bật Push thật

### Bước 1: Tạo bảng `user_device_tokens` trên Supabase
Mở **Supabase Dashboard → SQL Editor → New query**, dán và chạy file:

- [20261228100000_user_device_tokens.sql](../supabase/migrations/20261228100000_user_device_tokens.sql)

### Bước 2: Thêm `FIREBASE_SERVICE_ACCOUNT_JSON` lên Vercel
1. Vào Firebase Console → project **`bh-edu-mobile`** → **Project settings → Service accounts → Generate new private key**.
2. Vào **Vercel Dashboard → Settings → Environment Variables**, thêm biến:
   - **Key**: `FIREBASE_SERVICE_ACCOUNT_JSON`
   - **Value**: dán toàn bộ nội dung file JSON tải về (hoặc chuỗi base64) cho **Production** (và **Preview** nếu cần).
3. Bấm **Redeploy** bản mới nhất trên Vercel.

Backend [fcm.ts](../web/lib/notifications/fcm.ts) sẽ tự kích hoạt gửi FCM HTTP v1 cho:
- Nhắc học phí (`POST /api/admin/finance/reminders`)
- Kết quả duyệt/từ chối đơn của học sinh (`PATCH /api/requests/[id]`)

### Bước 3: Thêm 2 file config Firebase vào GitHub Secrets
Do repo đang public, `google-services.json` và `GoogleService-Info.plist` được đưa vào `.gitignore` và giải mã tự động khi GitHub Actions build release.

File chứa sẵn 2 chuỗi base64 trên máy cục bộ: `C:\bh-edu-backups\github-secrets-firebase-config.txt`

Thêm tại **GitHub → Settings → Secrets and variables → Actions**:
- `GOOGLE_SERVICES_JSON_BASE64`
- `GOOGLE_SERVICE_INFO_PLIST_BASE64`

*(Sau khi xong 3 bước trên, chỉ cần gắn tag `app-v1.3.5` để GitHub Actions tự phát hành bản APK đã tích hợp FCM.)*

---

## 2. Kích hoạt iOS ký số & tải lên TestFlight

Workflow [.github/workflows/flutter-ios.yml](../.github/workflows/flutter-ios.yml) chạy trên `macos-latest` mỗi khi phát hành tag `app-v*` hoặc chạy thủ công qua **workflow_dispatch**:
- `flutter analyze --no-fatal-infos`
- `flutter test`
- `flutter build ios --release --no-codesign`
- Đóng gói artifact `bh-edu-ios-unsigned.zip` (lưu 14 ngày)

Khi có tài khoản **Apple Developer Program** (99 USD/năm), thêm 6 GitHub Secrets sau:

| Secret | Mô tả |
|---|---|
| `APPLE_CERTIFICATE_BASE64` | Chứng chỉ iOS Distribution `.p12` đã mã hóa base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Mật khẩu file `.p12` |
| `APPLE_PROVISIONING_PROFILE_BASE64` | App Store Provisioning Profile `.mobileprovision` mã hóa base64 |
| `APP_STORE_CONNECT_API_KEY_ID` | Key ID của App Store Connect API Key |
| `APP_STORE_CONNECT_API_ISSUER_ID` | Issuer ID trong App Store Connect |
| `APP_STORE_CONNECT_API_KEY_BASE64` | File khóa `.p8` đã mã hóa base64 |

Ngay khi đủ các secrets trên, bước **Sign & upload IPA to TestFlight** trong workflow sẽ tự động build IPA và tải lên TestFlight mà không cần sửa code.
