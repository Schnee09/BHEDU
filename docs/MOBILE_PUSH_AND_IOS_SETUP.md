# Hướng dẫn kích hoạt Firebase Push & iOS TestFlight cho BH-EDU

Hệ thống thông báo đẩy (Push Notification) và quy trình build iOS đã được chuẩn bị sẵn theo dạng **cắm-và-chạy (plug-and-play)**. Khi chưa cấu hình Firebase hoặc Apple Developer, ứng dụng vẫn hoạt động bình thường với thông báo trong ứng dụng, chấm đỏ đếm chưa đọc và build iOS không ký trên GitHub Actions.

---

## 1. Kích hoạt Firebase Cloud Messaging (FCM Push)

### Bước 1: Áp dụng migration Supabase
Chạy file migration sau trên Supabase project `bh-edu` (SQL Editor hoặc Supabase CLI):

- [20261228100000_user_device_tokens.sql](../supabase/migrations/20261228100000_user_device_tokens.sql)

*(API `POST/DELETE /api/notifications/device-token` tự động bỏ qua an toàn nếu bảng chưa được tạo.)*

### Bước 2: Tạo project Firebase
1. Mở https://console.firebase.google.com và tạo project mới (vd: `bh-edu-mobile`).
2. Thêm ứng dụng **Android** với package name: `com.bhedu.bh_edu` (hoặc kiểm tra `applicationId` trong `flutter_app/android/app/build.gradle.kts`). Tải `google-services.json` đặt vào `flutter_app/android/app/google-services.json`.
3. Thêm ứng dụng **iOS** với Bundle ID: `com.bhedu.bhEdu`. Tải `GoogleService-Info.plist` đặt vào `flutter_app/ios/Runner/GoogleService-Info.plist`.
4. Vào **Project Settings → Service accounts → Generate new private key**, tải file JSON service account (tuyệt đối không commit file này lên Git).

### Bước 3: Thêm biến môi trường lên Vercel
Trên Vercel (Production & Preview), thêm biến secret:

- `FIREBASE_SERVICE_ACCOUNT_JSON`: dán toàn bộ nội dung file JSON service account (hoặc chuỗi base64 của file đó).

Backend `web/lib/notifications/fcm.ts` sẽ tự động kích hoạt gửi FCM HTTP v1 cho:
- Nhắc học phí (`POST /api/admin/finance/reminders`)
- Kết quả duyệt/từ chối đơn của học sinh (`PATCH /api/requests/[id]`)

### Bước 4: Gắn plugin vào Flutter
Thêm `firebase_core` và `firebase_messaging` vào `flutter_app/pubspec.yaml`, khởi tạo trong `main.dart`, và chuyển token từ `FirebaseMessaging.instance.getToken()` vào:

```dart
ref.read(pushRegistrationProvider.notifier).registerDeviceToken(token: token);
```

---

## 2. Kích hoạt iOS ký số & tải lên TestFlight

Workflow [.github/workflows/flutter-ios.yml](../.github/workflows/flutter-ios.yml) hiện tự động chạy trên `macos-latest` mỗi khi phát hành tag `app-v*` hoặc chạy thủ công qua **workflow_dispatch** (tránh chiếm hàng đợi macOS trùng lặp khi push `main`, vì `ci.yml` đã kiểm tra Flutter trên Linux):
- `flutter analyze --no-fatal-infos`
- `flutter test`
- `flutter build ios --release --no-codesign`
- Đóng gói artifact `bh-edu-ios-unsigned.zip` (lưu 14 ngày)

Khi đã có tài khoản **Apple Developer Program** (99 USD/năm), thêm 6 GitHub Secrets sau tại **Settings → Secrets and variables → Actions**:

| Secret | Mô tả |
|---|---|
| `APPLE_CERTIFICATE_BASE64` | Chứng chỉ iOS Distribution `.p12` đã mã hóa base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Mật khẩu file `.p12` |
| `APPLE_PROVISIONING_PROFILE_BASE64` | App Store Provisioning Profile `.mobileprovision` mã hóa base64 |
| `APP_STORE_CONNECT_API_KEY_ID` | Key ID của App Store Connect API Key |
| `APP_STORE_CONNECT_API_ISSUER_ID` | Issuer ID trong App Store Connect |
| `APP_STORE_CONNECT_API_KEY_BASE64` | File khóa `.p8` đã mã hóa base64 |

Ngay khi đủ các secrets trên, bước **Sign & upload IPA to TestFlight** trong workflow sẽ tự động build IPA và tải lên TestFlight mà không cần sửa code.
