import { localizeUserError } from '../localizeError';

describe('localizeUserError', () => {
  it('returns fallback for empty, null, or undefined input', () => {
    expect(localizeUserError(null)).toBe('Đã xảy ra lỗi. Vui lòng thử lại.');
    expect(localizeUserError(undefined, 'Lỗi mặc định')).toBe('Lỗi mặc định');
    expect(localizeUserError('   ', 'Lỗi mặc định')).toBe('Lỗi mặc định');
  });

  it('translates Supabase Auth errors into Vietnamese', () => {
    expect(localizeUserError({ message: 'Invalid login credentials' })).toBe(
      'Tên đăng nhập, mã định danh hoặc mật khẩu không chính xác.'
    );
    expect(localizeUserError('New password should be different from the old password.')).toBe(
      'Mật khẩu mới phải khác mật khẩu hiện tại.'
    );
    expect(localizeUserError('Password should be at least 8 characters')).toBe(
      'Mật khẩu phải có ít nhất 8 ký tự.'
    );
    expect(localizeUserError('Email not confirmed')).toBe(
      'Email tài khoản chưa được xác nhận. Vui lòng liên hệ trung tâm.'
    );
    expect(localizeUserError('Token has expired or is invalid')).toBe(
      'Mã xác thực hoặc liên kết đã hết hạn hoặc không hợp lệ.'
    );
    expect(
      localizeUserError('For security purposes, you can only request this after 42 seconds.')
    ).toBe('Vì lý do bảo mật, vui lòng thử lại sau 42 giây.');
    expect(localizeUserError('Auth session missing!')).toBe(
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    );
    expect(localizeUserError('User already registered')).toBe(
      'Email hoặc số điện thoại này đã được đăng ký.'
    );
    expect(localizeUserError('Signups not allowed for otp')).toBe(
      'Tính năng tự đăng ký hiện đang tắt. Vui lòng liên hệ trung tâm.'
    );
    expect(localizeUserError('Unsupported phone provider')).toBe(
      'Tính năng đăng nhập bằng OTP SMS hiện chưa được kích hoạt.'
    );
  });

  it('translates common network and HTTP errors into Vietnamese', () => {
    expect(localizeUserError(new TypeError('Failed to fetch'))).toBe(
      'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.'
    );
    expect(localizeUserError('Internal server error')).toBe(
      'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.'
    );
    expect(localizeUserError('Unauthorized')).toBe(
      'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập. Vui lòng đăng nhập lại.'
    );
    expect(localizeUserError('Forbidden')).toBe('Bạn không có quyền thực hiện thao tác này.');
    expect(localizeUserError('Rate limit exceeded')).toBe(
      'Bạn thao tác quá nhanh. Vui lòng chờ một lát rồi thử lại.'
    );
    expect(localizeUserError('Validation failed')).toBe(
      'Dữ liệu nhập chưa hợp lệ. Vui lòng kiểm tra lại.'
    );
    expect(localizeUserError('Resource not found')).toBe('Không tìm thấy dữ liệu yêu cầu.');
    expect(localizeUserError('Request failed (403)')).toBe(
      'Bạn không có quyền thực hiện thao tác này.'
    );
    expect(localizeUserError('Request failed (502)')).toBe(
      'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.'
    );
    expect(localizeUserError('Request failed (418)')).toBe(
      'Yêu cầu không thành công (mã lỗi 418). Vui lòng thử lại.'
    );
    expect(localizeUserError('Failed to fetch data')).toBe(
      'Không thể tải dữ liệu. Vui lòng thử lại.'
    );
    expect(localizeUserError('Mutation failed')).toBe(
      'Thao tác không thành công. Vui lòng thử lại.'
    );
  });

  it('preserves already-Vietnamese and custom messages unchanged', () => {
    expect(localizeUserError('Mật khẩu xác nhận không khớp')).toBe('Mật khẩu xác nhận không khớp');
    expect(localizeUserError('Nope')).toBe('Nope');
    expect(localizeUserError('Bad')).toBe('Bad');
  });
});
