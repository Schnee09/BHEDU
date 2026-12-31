'use client';

import { useEffect, useState } from 'react';
import { Printer, X, Loader2, AlertCircle } from 'lucide-react';
import { QRCode } from '@/components/ui/QRCode';
import { buildTuitionTransferMemo, buildVietQrPayload } from '@/lib/finance/vietqr';
import type { CenterBankInfo } from '@/components/finance/VietQrModal';
import type { Invoice } from '@/components/finance/types';

interface BatchTuitionNoticeModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYearId: string;
  classId: string;
  classNameLabel?: string;
  month: string;
  search: string;
  bankInfo: CenterBankInfo;
}

export default function BatchTuitionNoticeModal({
  isOpen,
  onClose,
  academicYearId,
  classId,
  classNameLabel,
  month,
  search,
  bankInfo,
}: BatchTuitionNoticeModalProps) {
  const [items, setItems] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !academicYearId) return;
    let cancelled = false;

    const loadInvoices = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: '1',
          limit: '100',
          academic_year_id: academicYearId,
          ...(classId ? { class_id: classId } : {}),
          ...(month ? { month: `${month}-01` } : {}),
          ...(search ? { search } : {}),
        });
        const res = await fetch(`/api/admin/finance/invoices?${params.toString()}`);
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || 'Không thể tải danh sách hóa đơn để in');
        }
        const raw: Invoice[] = Array.isArray(json.data) ? json.data : [];
        const unpaid = raw.filter(
          (inv) =>
            !['paid', 'cancelled'].includes(inv.status) &&
            Number(inv.total_amount || 0) - Number(inv.paid_amount || 0) > 0
        );
        if (!cancelled) {
          setItems(unpaid);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Lỗi tải danh sách hóa đơn');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadInvoices();
    return () => {
      cancelled = true;
    };
  }, [isOpen, academicYearId, classId, month, search]);

  if (!isOpen) return null;

  const hasBankConfig = Boolean(bankInfo.bankName && bankInfo.accountNumber);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 print:static print:inset-auto print:bg-white print:p-0 print:block">
      <div className="bg-white dark:bg-[#181613] rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-stone-200 dark:border-stone-800 shadow-2xl print:max-w-none print:max-h-none print:rounded-none print:border-0 print:shadow-none">
        {/* Modal Header (hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-stone-200 dark:border-stone-800 print:hidden">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-stone-100">
              In hàng loạt Phiếu báo học phí
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {classNameLabel ? `Lớp ${classNameLabel}` : 'Tất cả lớp theo bộ lọc'}
              {month ? ` • Tháng ${month}` : ''} • Tìm thấy{' '}
              <span className="font-bold text-stone-800 dark:text-stone-200">{items.length}</span>{' '}
              phiếu báo học phí chưa đóng
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={loading || items.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In {items.length} phiếu</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ in phiếu báo học phí"
              className="p-2 rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-stone-50 dark:bg-[#12100E] print:overflow-visible print:p-0 print:bg-white">
          {!hasBankConfig && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2 print:hidden">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Chưa cấu hình tài khoản ngân hàng tại <strong>Cài đặt → Thông tin chung</strong> nên
                phiếu in sẽ chưa kèm mã VietQR.
              </span>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-stone-500">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
              <p className="text-sm font-medium">
                Đang tải danh sách phiếu báo học phí chưa đóng...
              </p>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-rose-600 text-sm font-semibold">{error}</div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center text-stone-500 text-sm">
              Không có phiếu báo học phí chưa đóng nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3">
              {items.map((inv) => {
                const remaining = Math.max(
                  0,
                  Number(inv.total_amount || 0) - Number(inv.paid_amount || 0)
                );
                const memo = buildTuitionTransferMemo({
                  invoiceNumber: inv.invoice_number,
                  studentCode: inv.student?.student_code,
                  studentName: inv.student?.full_name,
                });
                const qrPayload = hasBankConfig
                  ? buildVietQrPayload({
                      bankNameOrBin: bankInfo.bankName,
                      accountNumber: bankInfo.accountNumber,
                      amount: remaining,
                      description: memo,
                    })
                  : null;

                return (
                  <article
                    key={inv.id}
                    className="rounded-2xl border border-stone-300 dark:border-stone-700 bg-white text-stone-900 p-4 break-inside-avoid print:rounded-lg print:border-stone-400 print:p-3"
                  >
                    <div className="border-b border-dashed border-stone-300 pb-2 mb-2.5 flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                          Trung tâm Giáo dục Bùi Hoàng
                        </p>
                        <h3 className="text-sm font-extrabold uppercase text-stone-900">
                          Phiếu báo học phí
                        </h3>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-stone-500">
                        {inv.invoice_number}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 text-xs flex-1 min-w-0">
                        <p>
                          <span className="text-stone-500">Học sinh:</span>{' '}
                          <strong className="text-stone-900">{inv.student?.full_name}</strong>
                        </p>
                        {inv.student?.student_code && (
                          <p>
                            <span className="text-stone-500">Mã HS:</span>{' '}
                            <span className="font-mono font-semibold">
                              {inv.student.student_code}
                            </span>
                          </p>
                        )}
                        {classNameLabel && (
                          <p>
                            <span className="text-stone-500">Lớp:</span>{' '}
                            <strong className="text-stone-900">{classNameLabel}</strong>
                          </p>
                        )}
                        <p>
                          <span className="text-stone-500">Hạn đóng:</span>{' '}
                          <span className="font-semibold">
                            {new Date(inv.due_date).toLocaleDateString('vi-VN')}
                          </span>
                        </p>
                        <div className="pt-1">
                          <p className="text-[11px] text-stone-500">Số tiền cần đóng:</p>
                          <p className="text-base font-black text-emerald-700">
                            {remaining.toLocaleString('vi-VN')} đ
                          </p>
                        </div>
                        {hasBankConfig && (
                          <div className="pt-1 text-[10px] text-stone-600 leading-snug space-y-0.5">
                            <p>
                              <strong>{bankInfo.bankName}</strong> • STK:{' '}
                              <strong className="font-mono">{bankInfo.accountNumber}</strong>
                            </p>
                            {bankInfo.accountHolder && <p>Chủ TK: {bankInfo.accountHolder}</p>}
                            <p className="truncate">
                              ND: <span className="font-mono font-semibold">{memo}</span>
                            </p>
                          </div>
                        )}
                      </div>

                      {qrPayload && (
                        <div className="shrink-0 flex flex-col items-center gap-1 border border-stone-200 rounded-xl p-1.5 bg-white">
                          <QRCode value={qrPayload} size={92} />
                          <span className="text-[9px] font-bold text-stone-500">Quét VietQR</span>
                        </div>
                      )}
                    </div>

                    <p className="mt-2 border-t border-dotted border-stone-200 pt-1.5 text-[9px] text-stone-500">
                      Phiếu báo học phí nội bộ • Không thay thế hóa đơn điện tử (HĐĐT).
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
