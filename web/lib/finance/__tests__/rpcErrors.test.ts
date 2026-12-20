import { localizeFinanceRpcMessage } from '../rpcErrors';

describe('localizeFinanceRpcMessage', () => {
  it.each([
    [
      'Payment amount exceeds the outstanding balance',
      'Số tiền thanh toán vượt quá công nợ còn lại của hóa đơn.',
    ],
    [
      'Payment and invoice must belong to the same student',
      'Khoản thanh toán và hóa đơn phải thuộc cùng một học sinh.',
    ],
    [
      'Allocated amount exceeds the available payment balance',
      'Tổng số tiền phân bổ vượt quá số dư chưa phân bổ của khoản thanh toán.',
    ],
    [
      'Refund amount exceeds the refundable balance',
      'Số tiền hoàn vượt quá số dư còn có thể hoàn.',
    ],
    [
      'Refund all invoice payments before cancellation',
      'Cần hoàn toàn bộ tiền đã thanh toán của hóa đơn trước khi hủy.',
    ],
    ['Invoice is already cancelled', 'Hóa đơn này đã bị hủy trước đó.'],
    ['Payment is not refundable', 'Khoản thanh toán này không ở trạng thái có thể hoàn tiền.'],
    [
      'Payment method is inactive or not found',
      'Phương thức thanh toán không tồn tại hoặc đang ngừng hoạt động.',
    ],
    [
      'Idempotency key already used with different refund parameters',
      'Mã chống gửi lặp đã được dùng cho giao dịch có thông số khác.',
    ],
    ['Invoice not found', 'Không tìm thấy hóa đơn.'],
    ['Payment not found', 'Không tìm thấy khoản thanh toán.'],
    [
      'Cannot allocate to cancelled invoice',
      'Hóa đơn không ở trạng thái có thể thanh toán hoặc phân bổ.',
    ],
    ['Invoice is not payable', 'Hóa đơn không ở trạng thái có thể thanh toán hoặc phân bổ.'],
  ])('translates "%s" to Vietnamese', (raw, expected) => {
    expect(localizeFinanceRpcMessage(raw)).toBe(expected);
  });

  it('preserves already-Vietnamese messages and uses fallback for empty values', () => {
    expect(localizeFinanceRpcMessage('Không đủ quyền thực hiện')).toBe('Không đủ quyền thực hiện');
    expect(localizeFinanceRpcMessage('', 'Lỗi mặc định')).toBe('Lỗi mặc định');
    expect(localizeFinanceRpcMessage(null, 'Lỗi mặc định')).toBe('Lỗi mặc định');
  });
});
