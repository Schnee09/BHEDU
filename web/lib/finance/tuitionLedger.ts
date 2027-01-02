import { encodeCsvRow } from '@/lib/export/csv';

export type PaymentChannel = 'cash' | 'bank_transfer' | 'other';

export const PAYMENT_CHANNEL_LABELS: Record<PaymentChannel, string> = {
  cash: 'Tiền mặt',
  bank_transfer: 'Chuyển khoản',
  other: 'Hình thức khác',
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  completed: 'Đã thu',
  received: 'Đã thu',
  verified: 'Đã xác minh',
  refunded: 'Đã hoàn tiền',
  pending: 'Chờ xử lý',
  cancelled: 'Đã hủy',
};

export interface TuitionLedgerPaymentInput {
  id: string;
  receipt_number?: string | null;
  amount: number | string | null;
  refunded_amount?: number | string | null;
  payment_date: string;
  status: string;
  reference_number?: string | null;
  notes?: string | null;
  student?:
    | { id?: string; full_name?: string | null; student_code?: string | null }
    | Array<{ id?: string; full_name?: string | null; student_code?: string | null }>
    | null;
  payment_method?:
    | { id?: string; name?: string | null; type?: string | null }
    | Array<{ id?: string; name?: string | null; type?: string | null }>
    | null;
  invoice?:
    | { id?: string; invoice_number?: string | null }
    | Array<{ id?: string; invoice_number?: string | null }>
    | null;
  allocations?: Array<{
    id?: string;
    amount?: number | string | null;
    invoice?:
      | { id?: string; invoice_number?: string | null }
      | Array<{ id?: string; invoice_number?: string | null }>
      | null;
  }> | null;
}

export interface TuitionLedgerRow {
  id: string;
  paymentDate: string;
  receiptNumber: string;
  studentCode: string;
  studentName: string;
  invoiceNumbers: string;
  methodName: string;
  channel: PaymentChannel;
  channelLabel: string;
  referenceNumber: string;
  grossAmount: number;
  refundedAmount: number;
  netAmount: number;
  status: string;
  statusLabel: string;
  notes: string;
}

export interface TuitionLedgerSummary {
  count: number;
  grossTotal: number;
  refundedTotal: number;
  netTotal: number;
  cashCount: number;
  cashGross: number;
  cashNet: number;
  bankCount: number;
  bankGross: number;
  bankNet: number;
  otherCount: number;
  otherGross: number;
  otherNet: number;
}

export interface TuitionLedgerResult {
  rows: TuitionLedgerRow[];
  summary: TuitionLedgerSummary;
}

function pickOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

export function classifyPaymentChannel(
  method?: { name?: string | null; type?: string | null } | null
): PaymentChannel {
  const type = (method?.type || '').trim().toLowerCase();
  const name = (method?.name || '').trim().toLowerCase();

  if (type === 'cash' || /tiền mặt|tien mat|cash/i.test(name)) {
    return 'cash';
  }
  if (
    ['bank_transfer', 'transfer', 'vietqr', 'qr', 'bank'].includes(type) ||
    /chuyển khoản|chuyen khoan|ngân hàng|ngan hang|vietqr|\bqr\b|bank|\bck\b/i.test(name)
  ) {
    return 'bank_transfer';
  }
  return 'other';
}

export function buildTuitionLedger(payments: TuitionLedgerPaymentInput[]): TuitionLedgerResult {
  const activePayments = payments.filter((p) => (p.status || '').toLowerCase() !== 'cancelled');

  const rows: TuitionLedgerRow[] = activePayments
    .map((p) => {
      const student = pickOne(p.student);
      const method = pickOne(p.payment_method);
      const directInvoice = pickOne(p.invoice);

      const invoiceNumSet = new Set<string>();
      if (directInvoice?.invoice_number) {
        invoiceNumSet.add(directInvoice.invoice_number);
      }
      for (const alloc of p.allocations || []) {
        const allocInv = pickOne(alloc.invoice);
        if (allocInv?.invoice_number) {
          invoiceNumSet.add(allocInv.invoice_number);
        }
      }

      const channel = classifyPaymentChannel(method);
      const grossAmount = Number(p.amount || 0);
      const refundedAmount = Number(p.refunded_amount || 0);
      const netAmount = Math.max(0, grossAmount - refundedAmount);
      const status = (p.status || 'received').toLowerCase();

      return {
        id: p.id,
        paymentDate: (p.payment_date || '').slice(0, 10),
        receiptNumber: (p.receipt_number || '').trim() || 'Phiếu cũ',
        studentCode: (student?.student_code || '').trim(),
        studentName: (student?.full_name || '').trim() || 'Học sinh',
        invoiceNumbers: Array.from(invoiceNumSet).join('; '),
        methodName: (method?.name || '').trim() || PAYMENT_CHANNEL_LABELS[channel],
        channel,
        channelLabel: PAYMENT_CHANNEL_LABELS[channel],
        referenceNumber: (p.reference_number || '').trim(),
        grossAmount,
        refundedAmount,
        netAmount,
        status,
        statusLabel: PAYMENT_STATUS_LABELS[status] || status,
        notes: (p.notes || '').trim(),
      };
    })
    .sort((a, b) => {
      const dateCmp = a.paymentDate.localeCompare(b.paymentDate);
      if (dateCmp !== 0) return dateCmp;
      return a.receiptNumber.localeCompare(b.receiptNumber);
    });

  const summary: TuitionLedgerSummary = {
    count: rows.length,
    grossTotal: 0,
    refundedTotal: 0,
    netTotal: 0,
    cashCount: 0,
    cashGross: 0,
    cashNet: 0,
    bankCount: 0,
    bankGross: 0,
    bankNet: 0,
    otherCount: 0,
    otherGross: 0,
    otherNet: 0,
  };

  for (const row of rows) {
    summary.grossTotal += row.grossAmount;
    summary.refundedTotal += row.refundedAmount;
    summary.netTotal += row.netAmount;

    if (row.channel === 'cash') {
      summary.cashCount += 1;
      summary.cashGross += row.grossAmount;
      summary.cashNet += row.netAmount;
    } else if (row.channel === 'bank_transfer') {
      summary.bankCount += 1;
      summary.bankGross += row.grossAmount;
      summary.bankNet += row.netAmount;
    } else {
      summary.otherCount += 1;
      summary.otherGross += row.grossAmount;
      summary.otherNet += row.netAmount;
    }
  }

  return { rows, summary };
}

export function buildTuitionLedgerCsv(ledger: TuitionLedgerResult, periodLabel: string): string {
  const { rows, summary } = ledger;

  const lines: string[] = [
    encodeCsvRow(['SỔ THU HỌC PHÍ NỘI BỘ - TRUNG TÂM GIÁO DỤC BÙI HOÀNG']),
    encodeCsvRow(['Kỳ đối soát', periodLabel]),
    encodeCsvRow([
      'Lưu ý',
      'Chứng từ tổng hợp nội bộ phục vụ kế toán/đối soát, không thay thế hóa đơn điện tử (HĐĐT).',
    ]),
    encodeCsvRow([]),
    encodeCsvRow([
      'STT',
      'Ngày thu',
      'Số biên nhận',
      'Mã học sinh',
      'Họ tên học sinh',
      'Mã phiếu báo',
      'Phương thức',
      'Nhóm thanh toán',
      'Mã tham chiếu',
      'Đã thu (VNĐ)',
      'Đã hoàn (VNĐ)',
      'Thực thu (VNĐ)',
      'Trạng thái',
      'Ghi chú',
    ]),
  ];

  rows.forEach((row, idx) => {
    lines.push(
      encodeCsvRow([
        idx + 1,
        row.paymentDate,
        row.receiptNumber,
        row.studentCode,
        row.studentName,
        row.invoiceNumbers,
        row.methodName,
        row.channelLabel,
        row.referenceNumber,
        row.grossAmount,
        row.refundedAmount,
        row.netAmount,
        row.statusLabel,
        row.notes,
      ])
    );
  });

  lines.push(encodeCsvRow([]));
  lines.push(
    encodeCsvRow([
      'TỔNG HỢP KỲ',
      periodLabel,
      `${summary.count} biên nhận`,
      '',
      '',
      '',
      '',
      '',
      '',
      summary.grossTotal,
      summary.refundedTotal,
      summary.netTotal,
      '',
      '',
    ])
  );
  lines.push(
    encodeCsvRow([
      'Trong đó - Tiền mặt',
      `${summary.cashCount} biên nhận`,
      '',
      '',
      '',
      '',
      '',
      'Tiền mặt',
      '',
      summary.cashGross,
      '',
      summary.cashNet,
      '',
      '',
    ])
  );
  lines.push(
    encodeCsvRow([
      'Trong đó - Chuyển khoản',
      `${summary.bankCount} biên nhận`,
      '',
      '',
      '',
      '',
      '',
      'Chuyển khoản',
      '',
      summary.bankGross,
      '',
      summary.bankNet,
      '',
      '',
    ])
  );
  if (summary.otherCount > 0) {
    lines.push(
      encodeCsvRow([
        'Trong đó - Hình thức khác',
        `${summary.otherCount} biên nhận`,
        '',
        '',
        '',
        '',
        '',
        'Hình thức khác',
        '',
        summary.otherGross,
        '',
        summary.otherNet,
        '',
        '',
      ])
    );
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
