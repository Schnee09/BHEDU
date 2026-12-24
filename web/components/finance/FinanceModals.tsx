'use client';

import type React from 'react';
import { Card } from '@/components/ui/Card';
import Icons from '@/components/ui/Icons';
import { Button } from '@/components/ui';
import type {
  ClassOption,
  Invoice,
  PaymentMethodOption,
  PaymentRecord,
} from '@/components/finance/types';

interface BulkGenerateInvoicesModalProps {
  open: boolean;
  classes: ClassOption[];
  bulkClassId: string;
  bulkMonth: string;
  bulkDueDate: string;
  bulkAmount: string;
  bulkDesc: string;
  isSubmitting: boolean;
  onClassChange: (value: string) => void;
  onMonthChange: (value: string) => void;
  onDueDateChange: (value: string) => void;
  onAmountChange: (value: string) => void;
  onDescChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function BulkGenerateInvoicesModal({
  open,
  classes,
  bulkClassId,
  bulkMonth,
  bulkDueDate,
  bulkAmount,
  bulkDesc,
  isSubmitting,
  onClassChange,
  onMonthChange,
  onDueDateChange,
  onAmountChange,
  onDescChange,
  onClose,
  onSubmit,
}: BulkGenerateInvoicesModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <Card className="bg-white dark:bg-stone-950 max-w-lg w-full p-8 rounded-3xl space-y-6 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute top-4 right-4 text-stone-500 hover:text-stone-700"
        >
          <Icons.Close className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold tracking-tight uppercase text-emerald-600">
          Tạo Hóa Đơn Hàng Loạt Theo Lớp
        </h2>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">Lớp học</label>
            <select
              required
              value={bulkClassId}
              onChange={(e) => onClassChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            >
              <option value="">Chọn lớp học...</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-500 uppercase">
                Tháng xuất hóa đơn
              </label>
              <input
                type="month"
                required
                value={bulkMonth}
                onChange={(e) => onMonthChange(e.target.value)}
                className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-stone-500 uppercase">Hạn đóng học phí</label>
              <input
                type="date"
                required
                value={bulkDueDate}
                onChange={(e) => onDueDateChange(e.target.value)}
                className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">
              Số tiền đóng tháng (VND - Tùy chọn)
            </label>
            <input
              type="number"
              placeholder="Để trống để lấy học phí mặc định của lớp"
              value={bulkAmount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">
              Nội dung / Mô tả hóa đơn (Tùy chọn)
            </label>
            <input
              type="text"
              placeholder="Ví dụ: Học phí Lớp 9T2 - Tháng 9"
              value={bulkDesc}
              onChange={(e) => onDescChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            />
          </div>

          <div className="pt-4 flex justify-end gap-3">
            <Button
              type="button"
              onClick={onClose}
              className="bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-sm font-bold"
            >
              Hủy
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold"
            >
              {isSubmitting ? 'Đang tạo...' : 'Tạo hóa đơn'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

interface RecordInvoicePaymentModalProps {
  invoice: Invoice | null;
  paymentMethods: PaymentMethodOption[];
  payAmount: string;
  payMethod: string;
  payRef: string;
  payNotes: string;
  isSubmitting: boolean;
  onAmountChange: (value: string) => void;
  onMethodChange: (value: string) => void;
  onRefChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onCopyZalo: (invoice: Invoice) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function RecordInvoicePaymentModal({
  invoice,
  paymentMethods,
  payAmount,
  payMethod,
  payRef,
  payNotes,
  isSubmitting,
  onAmountChange,
  onMethodChange,
  onRefChange,
  onNotesChange,
  onCopyZalo,
  onClose,
  onSubmit,
}: RecordInvoicePaymentModalProps) {
  if (!invoice) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <Card className="bg-white dark:bg-stone-950 max-w-md w-full p-8 rounded-3xl space-y-6 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute top-4 right-4 text-stone-500 hover:text-stone-700"
        >
          <Icons.Close className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold tracking-tight uppercase text-emerald-600">
          Ghi Nhận Thanh Toán Học Phí
        </h2>

        <div className="p-4 bg-stone-50 dark:bg-stone-900/40 rounded-2xl space-y-2">
          <p className="text-sm">
            Học sinh: <span className="font-bold">{invoice.student?.full_name}</span>
          </p>
          <p className="text-sm">
            Hóa đơn: <span className="font-mono">{invoice.invoice_number}</span>
          </p>
          <p className="text-sm text-red-500 font-semibold">
            Còn nợ: ₫{(invoice.total_amount - invoice.paid_amount).toLocaleString('vi-VN')}
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">
              Số tiền đóng thực tế (VND)
            </label>
            <input
              type="number"
              required
              value={payAmount}
              onChange={(e) => onAmountChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">Phương thức đóng</label>
            <select
              required
              value={payMethod}
              onChange={(e) => onMethodChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            >
              <option value="">Chọn phương thức...</option>
              {paymentMethods.map((method) => (
                <option key={method.id} value={method.id}>
                  {method.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">
              Mã tham chiếu giao dịch (Tùy chọn)
            </label>
            <input
              type="text"
              placeholder="Ví dụ: Mã GD ngân hàng"
              value={payRef}
              onChange={(e) => onRefChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-stone-500 uppercase">Ghi chú thêm</label>
            <textarea
              placeholder="Nhập ghi chú nếu có..."
              value={payNotes}
              onChange={(e) => onNotesChange(e.target.value)}
              className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none h-20 resize-none"
            />
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onCopyZalo(invoice)}
              className="px-3 py-2 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/30 rounded-xl text-xs font-bold hover:bg-amber-100 transition-all"
            >
              Sao chép Zalo
            </button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={onClose}
                className="bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-sm font-bold"
              >
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold"
              >
                {isSubmitting ? 'Đang ghi nhận...' : 'Xác nhận đóng học phí'}
              </Button>
            </div>
          </div>
        </form>
      </Card>
    </div>
  );
}

interface RefundPaymentModalProps {
  payment: PaymentRecord | null;
  refundAmount: string;
  refundReason: string;
  isSubmitting: boolean;
  onAmountChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}

export function RefundPaymentModal({
  payment,
  refundAmount,
  refundReason,
  isSubmitting,
  onAmountChange,
  onReasonChange,
  onClose,
  onSubmit,
}: RefundPaymentModalProps) {
  if (!payment) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <Card className="relative w-full max-w-md space-y-5 rounded-3xl bg-white p-7 shadow-2xl dark:bg-stone-950">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 cursor-pointer text-stone-500 hover:text-stone-800"
          aria-label="Đóng"
        >
          <Icons.Close className="h-5 w-5" />
        </button>
        <div>
          <h2 className="text-xl font-black text-rose-600">Hoàn tiền phiếu thu</h2>
          <p className="mt-1 text-sm text-stone-500">
            {payment.receipt_number || payment.id} · {payment.student?.full_name}
          </p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-xs font-bold uppercase text-stone-500">
            Số tiền hoàn (VND)
            <input
              required
              min="1"
              max={Number(payment.amount) - Number(payment.refunded_amount || 0)}
              type="number"
              value={refundAmount}
              onChange={(event) => onAmountChange(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm dark:border-white/10 dark:bg-stone-900/50"
            />
          </label>
          <label className="block text-xs font-bold uppercase text-stone-500">
            Lý do hoàn tiền
            <textarea
              required
              minLength={3}
              maxLength={500}
              value={refundReason}
              onChange={(event) => onReasonChange(event.target.value)}
              className="mt-1.5 h-24 w-full resize-none rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm dark:border-white/10 dark:bg-stone-900/50"
              placeholder="Nhập lý do để lưu lịch sử đối soát"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-stone-100 text-stone-700"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-rose-600 font-bold text-white hover:bg-rose-700"
            >
              {isSubmitting ? 'Đang hoàn...' : 'Xác nhận hoàn tiền'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

interface CancelInvoiceModalProps {
  invoice: Invoice | null;
  reason: string;
  isSubmitting: boolean;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}

export function CancelInvoiceModal({
  invoice,
  reason,
  isSubmitting,
  onReasonChange,
  onClose,
  onSubmit,
}: CancelInvoiceModalProps) {
  if (!invoice) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-invoice-title"
    >
      <Card className="relative w-full max-w-md space-y-5 rounded-3xl bg-white p-7 shadow-2xl dark:bg-stone-950">
        <button
          type="button"
          onClick={onClose}
          className="icon-only absolute right-4 top-4 cursor-pointer text-stone-500 hover:text-stone-800"
          aria-label="Đóng"
        >
          <Icons.Close className="h-5 w-5" />
        </button>
        <div>
          <h2 id="cancel-invoice-title" className="text-xl font-black text-rose-600">
            Hủy hóa đơn học phí
          </h2>
          <p className="mt-1 text-sm text-stone-500">
            {invoice.invoice_number} · {invoice.student?.full_name}
          </p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block text-xs font-bold uppercase text-stone-500">
            Lý do hủy hóa đơn (ít nhất 3 ký tự)
            <textarea
              required
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(event) => onReasonChange(event.target.value)}
              className="mt-1.5 h-24 w-full resize-none rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-sm dark:border-white/10 dark:bg-stone-900/50"
              placeholder="Ví dụ: Học sinh nghỉ học trước kỳ thu hoặc lập nhầm lớp"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-stone-100 text-stone-700"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || reason.trim().length < 3}
              className="rounded-xl bg-rose-600 font-bold text-white hover:bg-rose-700"
            >
              {isSubmitting ? 'Đang hủy...' : 'Xác nhận hủy'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
