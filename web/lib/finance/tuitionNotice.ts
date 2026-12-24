import { buildTuitionTransferMemo } from '@/lib/finance/vietqr';
import type { CenterBankInfo } from '@/components/finance/VietQrModal';
import type { Invoice } from '@/components/finance/types';

export interface BuildZaloTuitionMessageInput {
  invoice: Pick<
    Invoice,
    'invoice_number' | 'due_date' | 'total_amount' | 'paid_amount' | 'status' | 'student'
  >;
  className?: string;
  bankInfo?: CenterBankInfo;
  origin?: string;
}

export function buildZaloTuitionMessage({
  invoice,
  className,
  bankInfo,
  origin = 'https://bhedu.vercel.app',
}: BuildZaloTuitionMessageInput): string {
  const remaining = Math.max(
    0,
    Number(invoice.total_amount || 0) - Number(invoice.paid_amount || 0)
  );
  const dueDateStr = new Date(invoice.due_date).toLocaleDateString('vi-VN');
  const invoiceUrl = `${origin.replace(/\/+$/, '')}/dashboard/parent/finance`;
  const studentName = invoice.student?.full_name || '';
  const studentCode = invoice.student?.student_code || '';

  const lines: string[] = [
    '[TRUNG TÂM GIÁO DỤC BÙI HOÀNG - THÔNG BÁO HỌC PHÍ]',
    `Kính gửi Quý Phụ huynh học sinh ${studentName}${studentCode ? ` (${studentCode})` : ''},`,
    'Trung tâm xin gửi thông báo học phí:',
  ];

  if (className) {
    lines.push(`- Lớp: ${className}`);
  }

  lines.push(`- Mã hóa đơn: ${invoice.invoice_number}`);
  lines.push(
    `- Số tiền cần đóng: ${remaining.toLocaleString('vi-VN')} VNĐ (Tổng: ${Number(invoice.total_amount || 0).toLocaleString('vi-VN')} VNĐ)`
  );
  lines.push(`- Hạn nộp: ${dueDateStr}`);
  lines.push(`- Trạng thái: ${invoice.status === 'paid' ? 'Đã thanh toán' : 'Chờ thanh toán'}`);

  const hasBank = Boolean(bankInfo?.bankName && bankInfo?.accountNumber);
  if (hasBank && remaining > 0) {
    const memo = buildTuitionTransferMemo({
      invoiceNumber: invoice.invoice_number,
      studentCode: studentCode || undefined,
      studentName: studentName || undefined,
    });
    lines.push('--- Thông tin chuyển khoản ---');
    lines.push(`- Ngân hàng: ${bankInfo?.bankName}`);
    lines.push(`- Số tài khoản: ${bankInfo?.accountNumber}`);
    if (bankInfo?.accountHolder) {
      lines.push(`- Chủ tài khoản: ${bankInfo.accountHolder}`);
    }
    lines.push(`- Nội dung CK: ${memo}`);
  }

  lines.push(`- Xem chi tiết & quét mã VietQR: ${invoiceUrl}`);
  lines.push('(Mọi thắc mắc xin liên hệ Lễ tân / Kế toán trung tâm: 0899 060 686).');

  return lines.join('\n');
}
