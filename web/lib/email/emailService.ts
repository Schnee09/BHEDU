/**
 * Email Service
 * Handles sending emails using Resend or fallback to console logging
 */

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export async function sendEmail(options: EmailOptions) {
  const { to, subject, html, text } = options;

  // Check if Resend API key is configured
  const resendApiKey = process.env.RESEND_API_KEY;

  if (!resendApiKey) {
    console.log('📧 Email not sent (Resend API key not configured)');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Body: ${text || html}`);
    return { success: false, reason: 'Email service not configured' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'noreply@bh-edu.com',
        to,
        subject,
        html,
        text,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Failed to send email:', data);
      return { success: false, reason: data.message || 'Failed to send email' };
    }

    console.log('✅ Email sent successfully to:', to);
    return { success: true, id: data.id };
  } catch (error) {
    console.error('Error sending email:', error);
    return { success: false, reason: error instanceof Error ? error.message : 'Unknown error' };
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case "'":
        return '&#39;';
      case '"':
        return '&quot;';
      default:
        return char;
    }
  });
}

const ROLE_LABELS_VI: Record<string, string> = {
  super_admin: 'Quản trị cấp cao',
  owner: 'Chủ trung tâm',
  admin: 'Quản trị viên',
  staff: 'Nhân viên / Giáo vụ',
  teacher: 'Giáo viên',
  tutor: 'Gia sư',
  parent: 'Phụ huynh',
  student: 'Học sinh',
};

export function generateWelcomeEmail(data: {
  firstName: string;
  email: string;
  password: string;
  role: string;
  loginUrl: string;
}) {
  const { firstName, email, password, role, loginUrl } = data;
  const roleLabel = ROLE_LABELS_VI[role] || role;
  const safeName = escapeHtml(firstName);
  const safeEmail = escapeHtml(email);
  const safePassword = escapeHtml(password);
  const safeRole = escapeHtml(roleLabel);
  const safeLoginUrl = escapeHtml(loginUrl);
  const year = new Date().getFullYear();

  const html = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #1c1917; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(to right, #d97706, #eab308); color: white; padding: 30px; text-align: center; border-radius: 12px 12px 0 0; }
    .content { background: #fff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px; }
    .credentials { background: #fef3c7; border-left: 4px solid #d97706; padding: 15px; margin: 20px 0; border-radius: 4px; }
    .button { display: inline-block; background: #d97706; color: white !important; padding: 12px 30px; text-decoration: none; border-radius: 8px; margin: 20px 0; font-weight: bold; }
    .footer { text-align: center; color: #6b7280; font-size: 12px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin: 0;">Chào mừng đến với BH-EDU</h1>
      <p style="margin: 8px 0 0 0;">Trung tâm Giáo dục Bùi Hoàng</p>
    </div>
    <div class="content">
      <p>Kính gửi <strong>${safeName}</strong>,</p>

      <p>Tài khoản BH-EDU của bạn đã được khởi tạo thành công với vai trò <strong>${safeRole}</strong>.</p>

      <div class="credentials">
        <h3 style="margin-top: 0;">Thông tin đăng nhập</h3>
        <p style="margin: 5px 0;"><strong>Email / Tài khoản:</strong> ${safeEmail}</p>
        <p style="margin: 5px 0;"><strong>Mật khẩu tạm thời:</strong> ${safePassword}</p>
      </div>

      <p><strong>Lưu ý bảo mật:</strong> Vui lòng đổi mật khẩu ngay sau lần đăng nhập đầu tiên.</p>

      <div style="text-align: center;">
        <a href="${safeLoginUrl}" class="button">Đăng nhập ngay</a>
      </div>

      <h3>Các bước tiếp theo</h3>
      <ul>
        <li>Đăng nhập bằng thông tin tài khoản ở trên</li>
        <li>Kiểm tra và cập nhật thông tin cá nhân</li>
        <li>Đổi mật khẩu mới để bảo vệ tài khoản</li>
        ${role === 'teacher' || role === 'tutor' ? '<li>Xem danh sách lớp được phân công và lịch dạy</li><li>Thực hiện điểm danh và nhập điểm cho học sinh</li>' : ''}
        ${role === 'student' ? '<li>Xem thời khóa biểu lớp học</li><li>Theo dõi điểm số và chuyên cần</li>' : ''}
        ${role === 'parent' ? '<li>Theo dõi điểm số, chuyên cần và học phí của con</li>' : ''}
        ${role === 'admin' || role === 'owner' || role === 'super_admin' || role === 'staff' ? '<li>Truy cập trang quản trị để quản lý học sinh, lớp học và học phí</li>' : ''}
      </ul>

      <p>Nếu cần hỗ trợ, vui lòng liên hệ trung tâm qua hotline <strong>0899 060 686</strong>.</p>

      <p>Trân trọng,<br><strong>Trung tâm Giáo dục Bùi Hoàng (BH-EDU)</strong></p>
    </div>
    <div class="footer">
      <p>© ${year} Trung tâm Giáo dục Bùi Hoàng. Đây là email tự động, vui lòng không trả lời.</p>
    </div>
  </div>
</body>
</html>
  `;

  const text = `
Chào mừng ${firstName} đến với BH-EDU!

Tài khoản của bạn đã được tạo thành công với vai trò ${roleLabel}.

Thông tin đăng nhập:
Email / Tài khoản: ${email}
Mật khẩu tạm thời: ${password}

Đăng nhập tại: ${loginUrl}

Lưu ý: Vui lòng đổi mật khẩu ngay sau lần đăng nhập đầu tiên.

Trân trọng,
Trung tâm Giáo dục Bùi Hoàng (BH-EDU)
  `;

  return { html, text };
}

export function generatePasswordResetEmail(data: {
  firstName: string;
  newPassword: string;
  loginUrl: string;
}) {
  const { firstName, newPassword, loginUrl } = data;
  const safeName = escapeHtml(firstName);
  const safeNewPassword = escapeHtml(newPassword);
  const safeLoginUrl = escapeHtml(loginUrl);
  const year = new Date().getFullYear();

  const html = `
<!DOCTYPE html>
<html lang="vi">
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #1c1917; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(to right, #d97706, #eab308); color: white; padding: 30px; text-align: center; border-radius: 12px 12px 0 0; }
    .content { background: #fff; padding: 30px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px; }
    .credentials { background: #fef3c7; border-left: 4px solid #d97706; padding: 15px; margin: 20px 0; border-radius: 4px; }
    .button { display: inline-block; background: #d97706; color: white !important; padding: 12px 30px; text-decoration: none; border-radius: 8px; margin: 20px 0; font-weight: bold; }
    .footer { text-align: center; color: #6b7280; font-size: 12px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin: 0;">Đặt lại mật khẩu</h1>
      <p style="margin: 8px 0 0 0;">Hệ thống Quản lý BH-EDU</p>
    </div>
    <div class="content">
      <p>Kính gửi <strong>${safeName}</strong>,</p>

      <p>Mật khẩu tài khoản BH-EDU của bạn vừa được quản trị viên đặt lại.</p>

      <div class="credentials">
        <h3 style="margin-top: 0;">Mật khẩu mới của bạn</h3>
        <p style="margin: 5px 0; font-size: 18px; font-family: monospace;"><strong>${safeNewPassword}</strong></p>
      </div>

      <p><strong>Lưu ý bảo mật:</strong> Vui lòng đổi lại mật khẩu riêng ngay sau khi đăng nhập.</p>

      <div style="text-align: center;">
        <a href="${safeLoginUrl}" class="button">Đăng nhập ngay</a>
      </div>

      <p>Nếu bạn không yêu cầu thay đổi này, vui lòng liên hệ trung tâm ngay lập tức qua hotline <strong>0899 060 686</strong>.</p>

      <p>Trân trọng,<br><strong>Trung tâm Giáo dục Bùi Hoàng (BH-EDU)</strong></p>
    </div>
    <div class="footer">
      <p>© ${year} Trung tâm Giáo dục Bùi Hoàng. Đây là email tự động, vui lòng không trả lời.</p>
    </div>
  </div>
</body>
</html>
  `;

  const text = `
Đặt lại mật khẩu - BH-EDU

Kính gửi ${firstName},

Mật khẩu tài khoản BH-EDU của bạn vừa được quản trị viên đặt lại.

Mật khẩu mới: ${newPassword}

Đăng nhập tại: ${loginUrl}

Lưu ý: Vui lòng đổi lại mật khẩu riêng ngay sau khi đăng nhập.

Nếu bạn không yêu cầu thay đổi này, vui lòng liên hệ trung tâm ngay.

Trân trọng,
Trung tâm Giáo dục Bùi Hoàng (BH-EDU)
  `;

  return { html, text };
}
