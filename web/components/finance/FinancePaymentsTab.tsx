'use client';

import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui';
import FinanceRefundAction from '@/components/finance/FinanceRefundAction';
import type { PaginationMeta, PaymentRecord } from '@/components/finance/types';

interface FinancePaymentsTabProps {
  payments: PaymentRecord[];
  pagination: PaginationMeta;
  paymentPage: number;
  canRefund: boolean;
  onPageChange: (nextPage: number) => void;
  onOpenRefund: (payment: PaymentRecord) => void;
  onOpenReceipt: (payment: PaymentRecord) => void;
}

export default function FinancePaymentsTab({
  payments,
  pagination,
  paymentPage,
  canRefund,
  onPageChange,
  onOpenRefund,
  onOpenReceipt,
}: FinancePaymentsTabProps) {
  return (
    <div className="space-y-6 animate-fadeIn">
      <Card className="glass-crystal overflow-hidden rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-stone-900 dark:text-white">Lịch sử phiếu thu</h2>
            <p className="text-xs text-stone-500">
              Phiếu đã hoàn vẫn được giữ lại để đối soát và kiểm tra lịch sử.
            </p>
          </div>
          <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-bold text-stone-600 dark:bg-stone-800 dark:text-stone-300">
            {pagination.total} phiếu
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5">
            <thead>
              <tr className="text-left text-xs font-bold uppercase tracking-wider text-stone-500">
                <th className="px-4 py-3">Số phiếu</th>
                <th className="px-4 py-3">Học sinh</th>
                <th className="px-4 py-3">Phân bổ</th>
                <th className="px-4 py-3">Ngày thu</th>
                <th className="px-4 py-3">Phương thức</th>
                <th className="px-4 py-3 text-right">Đã thu</th>
                <th className="px-4 py-3 text-right">Đã hoàn</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-white/5">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-stone-500">
                    Chưa có phiếu thu trong năm học này.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => {
                  const refundable = Number(payment.amount) - Number(payment.refunded_amount || 0);
                  const allocated = (payment.allocations || []).reduce(
                    (sum, allocation) => sum + Number(allocation.amount),
                    0
                  );
                  const unallocated = Math.max(0, refundable - allocated);
                  return (
                    <tr key={payment.id} className="hover:bg-stone-50/60 dark:hover:bg-white/5">
                      <td className="px-4 py-3 text-sm font-bold">
                        {payment.receipt_number || 'Phiếu cũ'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm font-semibold">{payment.student?.full_name}</p>
                        <p className="text-[11px] text-stone-500">
                          {payment.student?.student_code || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-300">
                        <p className="font-bold">{payment.allocations?.length || 0} khoản</p>
                        {unallocated > 0 ? (
                          <p className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                            Chưa phân bổ ₫{unallocated.toLocaleString('vi-VN')}
                          </p>
                        ) : (
                          <p className="mt-1 text-emerald-600 dark:text-emerald-400">
                            Đã phân bổ đủ
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-stone-500">
                        {new Date(payment.payment_date).toLocaleDateString('vi-VN')}
                      </td>
                      <td className="px-4 py-3 text-sm">{payment.payment_method?.name || '—'}</td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-emerald-600">
                        ₫{Number(payment.amount).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-bold text-rose-600">
                        {Number(payment.refunded_amount || 0) > 0
                          ? `₫${Number(payment.refunded_amount).toLocaleString('vi-VN')}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(payment)}
                            className="rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 dark:border-white/10 dark:bg-stone-800 dark:text-stone-200 whitespace-nowrap cursor-pointer"
                          >
                            In biên lai
                          </button>
                          <FinanceRefundAction
                            canRefund={canRefund}
                            refundableAmount={refundable}
                            onRefund={() => onOpenRefund(payment)}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {pagination.totalPages > 1 && (
          <div className="mt-5 flex items-center justify-end gap-2 border-t border-stone-100 pt-5 dark:border-white/5">
            <Button
              disabled={paymentPage === 1}
              onClick={() => onPageChange(Math.max(1, paymentPage - 1))}
              className="px-3 py-1.5 text-xs"
            >
              Trước
            </Button>
            <span className="text-xs text-stone-500">
              {paymentPage}/{pagination.totalPages}
            </span>
            <Button
              disabled={paymentPage === pagination.totalPages}
              onClick={() => onPageChange(Math.min(pagination.totalPages, paymentPage + 1))}
              className="px-3 py-1.5 text-xs"
            >
              Sau
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
