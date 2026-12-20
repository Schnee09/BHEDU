const FINANCE_RPC_ERROR_MESSAGES: Array<[pattern: RegExp, message: string]> = [
  [
    /payment amount exceeds the outstanding balance/i,
    'Số tiền thanh toán vượt quá công nợ còn lại của hóa đơn.',
  ],
  [
    /payment and invoice must belong to the same student/i,
    'Khoản thanh toán và hóa đơn phải thuộc cùng một học sinh.',
  ],
  [
    /allocated amount exceeds the available payment balance/i,
    'Tổng số tiền phân bổ vượt quá số dư chưa phân bổ của khoản thanh toán.',
  ],
  [/refund amount exceeds the refundable balance/i, 'Số tiền hoàn vượt quá số dư còn có thể hoàn.'],
  [
    /refund all invoice payments before cancellation/i,
    'Cần hoàn toàn bộ tiền đã thanh toán của hóa đơn trước khi hủy.',
  ],
  [/invoice is already cancelled/i, 'Hóa đơn này đã bị hủy trước đó.'],
  [/payment is not refundable/i, 'Khoản thanh toán này không ở trạng thái có thể hoàn tiền.'],
  [
    /payment method is inactive or not found/i,
    'Phương thức thanh toán không tồn tại hoặc đang ngừng hoạt động.',
  ],
  [
    /idempotency key already used with different/i,
    'Mã chống gửi lặp đã được dùng cho giao dịch có thông số khác.',
  ],
  [/invoice not found/i, 'Không tìm thấy hóa đơn.'],
  [/payment not found/i, 'Không tìm thấy khoản thanh toán.'],
  [
    /cannot allocate to cancelled invoice|invoice is not payable/i,
    'Hóa đơn không ở trạng thái có thể thanh toán hoặc phân bổ.',
  ],
];

export function localizeFinanceRpcMessage(
  message?: string | null,
  fallback = 'Không thể thực hiện thao tác tài chính. Vui lòng thử lại.'
): string {
  const trimmed = message?.trim();
  if (!trimmed) return fallback;

  for (const [pattern, localized] of FINANCE_RPC_ERROR_MESSAGES) {
    if (pattern.test(trimmed)) return localized;
  }

  return trimmed;
}
