'use client';

import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui';
import Badge from '@/components/ui/badge';
import type { ClassOption, Invoice, PaginationMeta } from '@/components/finance/types';

interface FinanceInvoicesTabProps {
  classes: ClassOption[];
  invoices: Invoice[];
  pagination: PaginationMeta;
  loading?: boolean;
  invoicePage: number;
  invoiceSearch: string;
  selectedClass: string;
  selectedStatus: string;
  selectedMonth: string;
  canManage: boolean;
  onSearchChange: (value: string) => void;
  onClassChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onMonthChange: (value: string) => void;
  onResetFilters: () => void;
  onPageChange: (nextPage: number) => void;
  onCopyZalo: (invoice: Invoice) => void;
  onOpenQr: (invoice: Invoice) => void;
  onOpenBatchPrint: () => void;
  onOpenReminder: () => void;
  onOpenPayModal: (invoice: Invoice) => void;
  onCancelInvoice: (invoice: Invoice) => void;
}

export default function FinanceInvoicesTab({
  classes,
  invoices,
  pagination,
  loading = false,
  invoicePage,
  invoiceSearch,
  selectedClass,
  selectedStatus,
  selectedMonth,
  canManage,
  onSearchChange,
  onClassChange,
  onStatusChange,
  onMonthChange,
  onResetFilters,
  onPageChange,
  onCopyZalo,
  onOpenQr,
  onOpenBatchPrint,
  onOpenReminder,
  onOpenPayModal,
  onCancelInvoice,
}: FinanceInvoicesTabProps) {
  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Filters Bar */}
      <Card className="glass-crystal rounded-3xl p-6 flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[200px]">
          <input
            id="finance-invoice-search"
            name="invoice_search"
            type="text"
            placeholder="Tìm kiếm theo Tên học sinh hoặc Mã số..."
            value={invoiceSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
          />
        </div>

        <select
          id="finance-invoice-class"
          name="invoice_class"
          aria-label="Lọc theo lớp học"
          value={selectedClass}
          onChange={(e) => onClassChange(e.target.value)}
          className="px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm font-semibold focus:outline-none"
        >
          <option value="">Tất cả Lớp học</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          id="finance-invoice-status"
          name="invoice_status"
          aria-label="Lọc theo trạng thái phiếu báo"
          value={selectedStatus}
          onChange={(e) => onStatusChange(e.target.value)}
          className="px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm font-semibold focus:outline-none"
        >
          <option value="">Tất cả Trạng thái</option>
          <option value="pending">Chờ thanh toán</option>
          <option value="partial">Thanh toán một phần</option>
          <option value="paid">Đã thanh toán</option>
          <option value="overdue">Quá hạn</option>
          <option value="cancelled">Đã hủy</option>
        </select>

        <input
          id="finance-invoice-month"
          name="invoice_month"
          aria-label="Lọc theo tháng"
          type="month"
          value={selectedMonth}
          onChange={(e) => onMonthChange(e.target.value)}
          className="px-4 py-2.5 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-sm focus:outline-none"
        />

        <Button
          onClick={onResetFilters}
          className="bg-stone-200 hover:bg-stone-300 dark:bg-stone-850 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 rounded-xl text-sm font-bold"
        >
          Xóa lọc
        </Button>

        <Button
          onClick={onOpenBatchPrint}
          className="bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-bold"
        >
          In phiếu báo
        </Button>

        {canManage && (
          <Button
            onClick={onOpenReminder}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold"
          >
            Nhắc qua app
          </Button>
        )}
      </Card>

      {/* Invoices List (Mobile cards + Desktop table) */}
      <Card className="glass-crystal rounded-3xl p-4 sm:p-6 overflow-hidden">
        <div className="md:hidden space-y-3">
          {loading && invoices.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-500 font-medium animate-pulse">
              Đang tải danh sách phiếu báo học phí...
            </p>
          ) : invoices.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-400 font-medium">
              Không tìm thấy phiếu báo học phí nào phù hợp.
            </p>
          ) : (
            invoices.map((inv) => {
              const debt = Math.max(0, inv.total_amount - inv.paid_amount);
              const statusLabel =
                inv.status === 'paid'
                  ? 'Đã đóng'
                  : inv.status === 'partial'
                    ? 'Đóng một phần'
                    : inv.status === 'cancelled'
                      ? 'Đã hủy'
                      : inv.status === 'pending'
                        ? 'Chờ thu'
                        : 'Quá hạn';
              return (
                <div
                  key={inv.id}
                  className="rounded-2xl border border-stone-200/80 dark:border-white/10 bg-white dark:bg-stone-900/60 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-stone-900 dark:text-white truncate">
                        {inv.student?.full_name}
                      </p>
                      <p className="text-xs font-mono text-stone-500">
                        {inv.invoice_number}
                        {inv.student?.student_code ? ` • ${inv.student.student_code}` : ''}
                      </p>
                    </div>
                    <Badge
                      color={
                        inv.status === 'paid'
                          ? 'green'
                          : inv.status === 'cancelled'
                            ? 'gray'
                            : inv.status === 'overdue'
                              ? 'red'
                              : 'yellow'
                      }
                      className="rounded-full uppercase text-[9px] font-black px-2 py-0.5 shrink-0"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-stone-500">Tổng: </span>
                      <strong>₫{inv.total_amount.toLocaleString('vi-VN')}</strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Đã đóng: </span>
                      <strong className="text-emerald-600">
                        ₫{inv.paid_amount.toLocaleString('vi-VN')}
                      </strong>
                    </div>
                    <div>
                      <span className="text-stone-500">Hạn đóng: </span>
                      <span>{new Date(inv.due_date).toLocaleDateString('vi-VN')}</span>
                    </div>
                    {debt > 0 && (
                      <div>
                        <span className="text-stone-500">Còn nợ: </span>
                        <strong className="text-rose-600">₫{debt.toLocaleString('vi-VN')}</strong>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {!['paid', 'cancelled'].includes(inv.status) && debt > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenQr(inv)}
                        className="px-2.5 py-1.5 bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 rounded-lg text-xs font-semibold"
                      >
                        Mã QR
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCopyZalo(inv)}
                      className="px-2.5 py-1.5 bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 rounded-lg text-xs font-semibold"
                    >
                      Zalo
                    </button>
                    {canManage && !['paid', 'cancelled'].includes(inv.status) && (
                      <Button
                        onClick={() => onOpenPayModal(inv)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs py-1.5 px-3 font-semibold"
                      >
                        Ghi nhận đóng
                      </Button>
                    )}
                    {canManage && Number(inv.paid_amount) === 0 && inv.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => onCancelInvoice(inv)}
                        className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600"
                      >
                        Hủy
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5">
            <thead>
              <tr className="text-left text-xs font-bold text-stone-500 uppercase tracking-wider">
                <th className="px-3.5 py-3.5 whitespace-nowrap">Mã phiếu báo</th>
                <th className="px-3.5 py-3.5 whitespace-nowrap">Học sinh</th>
                <th className="px-3.5 py-3.5 whitespace-nowrap">Hạn đóng</th>
                <th className="px-3.5 py-3.5 text-right whitespace-nowrap">Tổng tiền</th>
                <th className="px-3.5 py-3.5 text-right whitespace-nowrap">Đã đóng</th>
                <th className="px-3.5 py-3.5 text-center whitespace-nowrap">Trạng thái</th>
                <th className="px-3.5 py-3.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-white/5">
              {loading && invoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center text-stone-500 font-medium animate-pulse"
                  >
                    Đang tải danh sách phiếu báo học phí...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-stone-400 font-medium">
                    Không tìm thấy phiếu báo học phí nào phù hợp.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const todayIso = new Date().toISOString().slice(0, 10);
                  const isEffectivelyOverdue =
                    inv.status === 'overdue' ||
                    (!['paid', 'cancelled'].includes(inv.status) &&
                      Number(inv.total_amount) - Number(inv.paid_amount) > 0 &&
                      Boolean(inv.due_date) &&
                      inv.due_date.slice(0, 10) < todayIso);
                  return (
                    <tr
                      key={inv.id}
                      className="hover:bg-stone-50/50 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="px-3.5 py-3.5 font-mono font-bold text-xs whitespace-nowrap">
                        {inv.invoice_number}
                      </td>
                      <td className="px-3.5 py-3.5">
                        <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                          {inv.student?.full_name}
                        </p>
                        <p className="text-[11px] font-mono text-stone-500">
                          {inv.student?.student_code || '—'}
                        </p>
                      </td>
                      <td className="px-3.5 py-3.5 whitespace-nowrap">
                        <p className="text-sm text-stone-700 dark:text-stone-300 leading-snug">
                          {new Date(inv.due_date).toLocaleDateString('vi-VN')}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          PH: {new Date(inv.issue_date).toLocaleDateString('vi-VN')}
                        </p>
                      </td>
                      <td className="px-3.5 py-3.5 text-right text-sm font-bold whitespace-nowrap tabular-nums">
                        ₫{inv.total_amount.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-3.5 py-3.5 text-right text-sm text-green-600 font-semibold whitespace-nowrap tabular-nums">
                        ₫{inv.paid_amount.toLocaleString('vi-VN')}
                      </td>
                      <td className="px-3.5 py-3.5 text-center whitespace-nowrap">
                        <Badge
                          color={
                            inv.status === 'paid'
                              ? 'green'
                              : inv.status === 'cancelled'
                                ? 'gray'
                                : isEffectivelyOverdue
                                  ? 'red'
                                  : 'yellow'
                          }
                          className="rounded-full uppercase text-[9px] font-black px-2.5 py-1 whitespace-nowrap"
                        >
                          {inv.status === 'paid'
                            ? 'Đã đóng'
                            : inv.status === 'cancelled'
                              ? 'Đã hủy'
                              : isEffectivelyOverdue
                                ? 'Quá hạn'
                                : inv.status === 'partial'
                                  ? 'Một phần'
                                  : 'Chờ thu'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3.5 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                          {!['paid', 'cancelled'].includes(inv.status) &&
                            inv.total_amount - inv.paid_amount > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenQr(inv)}
                                className="px-2 py-1.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-400 border border-blue-500/20 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                                title="Hiển thị mã VietQR chuyển khoản học phí"
                                aria-label="Mã QR"
                              >
                                QR
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => onCopyZalo(inv)}
                            className="px-2 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/20 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                            title="Sao chép tin nhắn Zalo gửi phụ huynh"
                            aria-label="Sao chép Zalo"
                          >
                            Zalo
                          </button>
                          {canManage && !['paid', 'cancelled'].includes(inv.status) && (
                            <Button
                              onClick={() => onOpenPayModal(inv)}
                              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs py-1.5 px-2.5 font-semibold whitespace-nowrap"
                              title="Ghi nhận thanh toán học phí"
                              aria-label="Ghi nhận đóng"
                            >
                              Thu tiền
                            </Button>
                          )}
                          {canManage &&
                            Number(inv.paid_amount) === 0 &&
                            inv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => onCancelInvoice(inv)}
                                className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/30 whitespace-nowrap cursor-pointer"
                                title="Hủy phiếu báo học phí"
                                aria-label="Hủy phiếu báo"
                              >
                                Hủy
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between pt-6 border-t border-stone-100 dark:border-white/5 mt-4">
            <span className="text-xs text-stone-500">
              Trang {pagination.page} / {pagination.totalPages} ({pagination.total} phiếu báo)
            </span>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => onPageChange(Math.max(1, invoicePage - 1))}
                disabled={invoicePage === 1}
                className="px-3 py-1.5 text-xs bg-stone-100 dark:bg-stone-900 border rounded-lg"
              >
                Trước
              </Button>
              <Button
                onClick={() => onPageChange(Math.min(pagination.totalPages, invoicePage + 1))}
                disabled={invoicePage === pagination.totalPages}
                className="px-3 py-1.5 text-xs bg-stone-100 dark:bg-stone-900 border rounded-lg"
              >
                Sau
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
