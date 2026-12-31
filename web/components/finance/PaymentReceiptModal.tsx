'use client';

import { Printer, X } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui';
import type { PaymentRecord } from '@/components/finance/types';

interface PaymentReceiptModalProps {
  payment: PaymentRecord | null;
  onClose: () => void;
}

export default function PaymentReceiptModal({ payment, onClose }: PaymentReceiptModalProps) {
  if (!payment) return null;

  const formattedDate = new Date(payment.payment_date).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const netPaid = Math.max(0, Number(payment.amount) - Number(payment.refunded_amount || 0));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <Card className="relative w-full max-w-lg rounded-3xl bg-white p-6 sm:p-8 shadow-2xl dark:bg-stone-950 space-y-5 max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="icon-only print:hidden absolute right-4 top-4 rounded-xl p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Printable Receipt Body */}
        <div className="space-y-5 text-stone-900 dark:text-stone-100">
          <div className="border-b border-stone-200 pb-4 text-center dark:border-white/10">
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-600">
              Trung tâm Giáo dục Bùi Hoàng (BH-EDU)
            </p>
            <h2
              id="receipt-modal-title"
              className="mt-1 text-xl font-black uppercase tracking-tight"
            >
              Biên nhận thu học phí nội bộ
            </h2>
            <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              Chứng từ nội bộ — không thay thế hóa đơn điện tử (HĐĐT)
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Số phiếu:{' '}
              <strong className="font-mono">{payment.receipt_number || payment.id}</strong> · Ngày
              thu: <strong>{formattedDate}</strong>
            </p>
          </div>

          <div className="space-y-2 rounded-2xl bg-stone-50 p-4 text-sm dark:bg-stone-900/50">
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Học sinh</span>
              <span className="font-bold text-right">{payment.student?.full_name || '—'}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Mã học sinh</span>
              <span className="font-mono font-semibold">
                {payment.student?.student_code || '—'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Phương thức</span>
              <span className="font-semibold">{payment.payment_method?.name || '—'}</span>
            </div>
            {payment.reference_number && (
              <div className="flex justify-between gap-3">
                <span className="text-stone-500">Mã tham chiếu</span>
                <span className="font-mono text-xs">{payment.reference_number}</span>
              </div>
            )}
          </div>

          {/* Allocations breakdown */}
          {payment.allocations && payment.allocations.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Chi tiết phiếu báo học phí đã phân bổ
              </p>
              <div className="divide-y divide-stone-100 rounded-2xl border border-stone-200/80 dark:divide-white/5 dark:border-white/10">
                {payment.allocations.map((alloc) => (
                  <div
                    key={alloc.id}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <span className="font-mono font-semibold">
                      {alloc.invoice?.invoice_number || 'Phiếu báo học phí'}
                    </span>
                    <span className="font-bold">
                      ₫{Number(alloc.amount || 0).toLocaleString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Totals */}
          <div className="space-y-1.5 border-t border-stone-200 pt-4 text-sm dark:border-white/10">
            <div className="flex justify-between">
              <span className="text-stone-500">Tổng tiền đã thu</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400">
                ₫{Number(payment.amount || 0).toLocaleString('vi-VN')}
              </span>
            </div>
            {Number(payment.refunded_amount || 0) > 0 && (
              <>
                <div className="flex justify-between text-xs text-rose-600">
                  <span>Đã hoàn lại</span>
                  <span className="font-bold">
                    -₫{Number(payment.refunded_amount).toLocaleString('vi-VN')}
                  </span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>Thực thu còn lại</span>
                  <span>₫{netPaid.toLocaleString('vi-VN')}</span>
                </div>
              </>
            )}
          </div>

          {/* Signature blocks (for printed receipt) */}
          <div className="grid grid-cols-2 gap-4 pt-6 text-center text-xs text-stone-500">
            <div>
              <p className="font-bold text-stone-700 dark:text-stone-300">Người nộp tiền</p>
              <p className="mt-10 italic">(Ký và ghi rõ họ tên)</p>
            </div>
            <div>
              <p className="font-bold text-stone-700 dark:text-stone-300">Người thu tiền</p>
              <p className="mt-10 italic">(Ký và ghi rõ họ tên)</p>
            </div>
          </div>

          <p className="border-t border-dashed border-stone-200 pt-3 text-center text-[10px] leading-relaxed text-stone-500 dark:border-white/10 dark:text-stone-400">
            * Biên nhận chỉ dùng để đối chiếu nội bộ giữa Trung tâm Giáo dục Bùi Hoàng và phụ
            huynh/học sinh, không có giá trị thay thế hóa đơn điện tử theo Nghị định 123/2020/NĐ-CP.
          </p>
        </div>

        <div className="print:hidden flex justify-end gap-2 pt-2 border-t border-stone-100 dark:border-white/5">
          <Button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-stone-100 text-stone-700 hover:bg-stone-200 text-xs font-bold"
          >
            Đóng
          </Button>
          <Button
            type="button"
            onClick={() => window.print()}
            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            In biên nhận
          </Button>
        </div>
      </Card>
    </div>
  );
}
