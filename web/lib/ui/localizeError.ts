/**
 * Translate common Supabase Auth, network, and generic HTTP error messages
 * into clear, friendly Vietnamese for end users. Already-Vietnamese or custom
 * domain messages pass through unchanged.
 */
export function localizeUserError(
  input: unknown,
  fallback: string = 'Đã xảy ra lỗi. Vui lòng thử lại.'
): string {
  let raw = '';
  if (input instanceof Error) {
    raw = input.message;
  } else if (typeof input === 'string') {
    raw = input;
  } else if (
    input &&
    typeof input === 'object' &&
    'message' in input &&
    typeof (input as { message?: unknown }).message === 'string'
  ) {
    raw = (input as { message: string }).message;
  }

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  const lower = trimmed.toLowerCase();

  // Supabase Auth errors
  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_grant') ||
    lower.includes('wrong password')
  ) {
    return 'Tên đăng nhập, mã định danh hoặc mật khẩu không chính xác.';
  }
  if (lower.includes('new password should be different from the old password')) {
    return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  }
  const minPwdMatch = trimmed.match(/password should be at least (\d+)/i);
  if (minPwdMatch?.[1]) {
    return `Mật khẩu phải có ít nhất ${minPwdMatch[1]} ký tự.`;
  }
  if (lower.includes('email not confirmed')) {
    return 'Email tài khoản chưa được xác nhận. Vui lòng liên hệ trung tâm.';
  }
  if (
    lower.includes('token has expired') ||
    lower.includes('otp expired') ||
    /invalid.*otp/i.test(trimmed)
  ) {
    return 'Mã xác thực hoặc liên kết đã hết hạn hoặc không hợp lệ.';
  }
  const rateWaitMatch = trimmed.match(
    /for security purposes,\s*you can only request this after (\d+)/i
  );
  if (rateWaitMatch?.[1]) {
    return `Vì lý do bảo mật, vui lòng thử lại sau ${rateWaitMatch[1]} giây.`;
  }
  if (lower.includes('auth session missing') || /session.*expired/i.test(trimmed)) {
    return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  }
  if (lower.includes('user already registered')) {
    return 'Email hoặc số điện thoại này đã được đăng ký.';
  }
  if (lower.includes('signups not allowed')) {
    return 'Tính năng tự đăng ký hiện đang tắt. Vui lòng liên hệ trung tâm.';
  }
  if (/sms.*not.*enabled/i.test(trimmed) || lower.includes('phone provider')) {
    return 'Tính năng đăng nhập bằng OTP SMS hiện chưa được kích hoạt.';
  }

  // Exact generic fetch / mutation fallbacks (check before substring 'failed to fetch')
  if (lower === 'failed to fetch data') {
    return 'Không thể tải dữ liệu. Vui lòng thử lại.';
  }
  if (lower === 'mutation failed') {
    return 'Thao tác không thành công. Vui lòng thử lại.';
  }

  // Generic network / HTTP / API errors
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.';
  }
  if (lower === 'internal server error' || lower.includes('internal server error')) {
    return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.';
  }
  if (lower === 'unauthorized' || lower.includes('authentication required')) {
    return 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại.';
  }
  if (lower === 'forbidden' || lower.includes('permission denied')) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit exceeded')) {
    return 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.';
  }
  if (lower === 'validation failed') {
    return 'Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại.';
  }
  if (lower === 'resource not found') {
    return 'Không tìm thấy dữ liệu yêu cầu.';
  }

  const reqStatusMatch = trimmed.match(/^request failed \((\d+)\)$/i);
  if (reqStatusMatch?.[1]) {
    const code = Number(reqStatusMatch[1]);
    if (code === 401) {
      return 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại.';
    }
    if (code === 403) {
      return 'Bạn không có quyền thực hiện thao tác này.';
    }
    if (code === 404) {
      return 'Không tìm thấy dữ liệu yêu cầu.';
    }
    if (code === 429) {
      return 'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.';
    }
    if (code >= 500) {
      return 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.';
    }
    return `Yêu cầu không thành công (mã lỗi ${code}). Vui lòng thử lại.`;
  }

  return trimmed;
}
