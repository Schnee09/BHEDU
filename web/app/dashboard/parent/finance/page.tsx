'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, AlertCircle, CheckCircle2, CreditCard, QrCode, Clock } from 'lucide-react';
import { useProfile } from '@/hooks/useProfile';
import { useFetch } from '@/hooks/useFetch';
import { getApprovedParentLinks } from '@/lib/parents/links';
import EmptyState from '@/components/EmptyState';
import VietQrModal, { type CenterBankInfo } from '@/components/finance/VietQrModal';
import { cn } from '@/lib/utils';

interface ChildInvoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  total_amount: number;
  paid_amount: number;
  status: string;
  notes: string | null;
  items: Array<{ id: string; description: string; amount: number }>;
}

interface ChildInvoicesResponse {
  student: { id: string; full_name: string; student_code: string | null };
  invoices: ChildInvoice[];
  summary: {
    totalInvoiced: number;
    totalPaid: number;
    totalDebt: number;
    openCount: number;
  };
  bankInfo: CenterBankInfo;
}

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  paid: {
    label: 'Đã đóng đủ',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40',
  },
  partial: {
    label: 'Đóng một phần',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40',
  },
  overdue: {
    label: 'Quá hạn',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/40',
  },
  pending: {
    label: 'Chờ thanh toán',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40',
  },
};

export default function ParentFinancePage() {
  const { profile, loading: profileLoading } = useProfile();
  const searchParams = useSearchParams();
  const queryChildId = searchParams.get('child_id') || '';

  const [selectedChildOverride, setSelectedChildOverride] = useState('');
  const [qrInvoice, setQrInvoice] = useState<ChildInvoice | null>(null);

  const {
    data: linksData,
    loading: linksLoading,
    error: linksError,
  } = useFetch<unknown>(profile?.role === 'parent' ? '/api/parent/links' : null);

  const children = getApprovedParentLinks(linksData).map((link) => ({
    student_id: link.student_id,
    student_name: link.student?.full_name || 'Học sinh',
    student_code: link.student?.student_code || '',
  }));

  const activeChildId =
    selectedChildOverride ||
    (children.some((c) => c.student_id === queryChildId)
      ? queryChildId
      : children[0]?.student_id) ||
    '';

  const {
    data: financeRes,
    loading: invoicesLoading,
    error: invoicesError,
  } = useFetch<{ success?: boolean; data?: ChildInvoicesResponse }>(
    activeChildId ? `/api/parent/child/${activeChildId}/invoices` : null
  );

  const financeData: ChildInvoicesResponse | null =
    (financeRes as { data?: ChildInvoicesResponse } | null)?.data ||
    (financeRes && 'invoices' in financeRes
      ? (financeRes as unknown as ChildInvoicesResponse)
      : null);

  if (profileLoading || linksLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <div className="w-10 h-10 border-3 border-amber-500/20 border-t-amber-500 rounded-full animate-spin" />
        <p className="text-stone-400 font-bold text-xs">Đang tải thông tin học phí...</p>
      </div>
    );
  }

  if (linksError || profile?.role !== 'parent') {
    return (
      <div className="p-4 sm:p-8 max-w-lg mx-auto">
        <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/30 rounded-2xl p-4 flex items-center gap-3 text-rose-700 dark:text-rose-400">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <p className="text-xs font-bold">
            {linksError
              ? 'Không thể tải dữ liệu học phí. Vui lòng thử lại sau.'
              : 'Vui lòng đăng nhập bằng tài khoản phụ huynh.'}
          </p>
        </div>
      </div>
    );
  }

  if (children.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-2xl mx-auto min-h-[60vh] flex flex-col items-center justify-center">
        <EmptyState
          title="Chưa kết nối học sinh"
          description="Bạn cần liên kết tài khoản học sinh và chờ trung tâm duyệt để theo dõi học phí của con."
          action={{ label: 'Kết nối học sinh ngay', href: '/dashboard/parent/link-student' }}
        />
      </div>
    );
  }

  const summary = financeData?.summary || {
    totalInvoiced: 0,
    totalPaid: 0,
    totalDebt: 0,
    openCount: 0,
  };
  const invoices = financeData?.invoices || [];
  const bankInfo: CenterBankInfo = financeData?.bankInfo || {
    bankName: '',
    accountNumber: '',
    accountHolder: '',
  };

  return (
    <div className="py-3 sm:py-6 px-2.5 sm:px-6 lg:px-10 max-w-5xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-200/60 dark:border-white/5">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard/parent"
            className="w-10 h-10 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 flex items-center justify-center text-stone-600 dark:text-stone-300 shrink-0"
            aria-label="Quay lại cổng phụ huynh"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-white uppercase tracking-tight">
              Học phí của con
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Tra cứu phiếu báo học phí nội bộ, biên nhận đã đóng và mã chuyển khoản VietQR
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
              Phiếu báo &amp; biên nhận trên hệ thống là chứng từ nội bộ, không thay thế hóa đơn
              điện tử (HĐĐT).
            </p>
          </div>
        </div>
      </div>

      {/* Child Switcher */}
      {children.length > 1 && (
        <div className="flex items-center gap-2 p-1.5 bg-stone-100 dark:bg-stone-800 rounded-2xl overflow-x-auto">
          {children.map((child) => {
            const isSelected = child.student_id === activeChildId;
            return (
              <button
                key={child.student_id}
                type="button"
                onClick={() => setSelectedChildOverride(child.student_id)}
                className={cn(
                  'px-3.5 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer',
                  isSelected
                    ? 'bg-white dark:bg-stone-900 text-amber-600 dark:text-amber-400 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
                )}
              >
                {child.student_name}
              </button>
            );
          })}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-stone-200/80 bg-white p-4 dark:border-white/10 dark:bg-stone-900">
          <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Tổng học phí
          </p>
          <p className="mt-1 text-xl font-black text-stone-900 dark:text-white">
            ₫{summary.totalInvoiced.toLocaleString('vi-VN')}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/40 p-4 dark:border-emerald-900/40 dark:bg-emerald-950/20">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Đã thanh toán
          </p>
          <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">
            ₫{summary.totalPaid.toLocaleString('vi-VN')}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200/70 bg-rose-50/40 p-4 dark:border-rose-900/40 dark:bg-rose-950/20">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Còn cần đóng ({summary.openCount} hóa đơn)
          </p>
          <p className="mt-1 text-xl font-black text-rose-600 dark:text-rose-400">
            ₫{summary.totalDebt.toLocaleString('vi-VN')}
          </p>
        </div>
      </div>

      {/* Invoices List */}
      {invoicesLoading ? (
        <div className="py-12 text-center text-xs font-bold text-stone-400 animate-pulse">
          Đang tải danh sách hóa đơn...
        </div>
      ) : invoicesError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-300">
          Không thể tải hóa đơn học phí. Vui lòng thử lại sau.
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-200 bg-white p-10 text-center dark:border-white/10 dark:bg-stone-900">
          <CreditCard className="w-8 h-8 mx-auto text-stone-300 mb-2" />
          <p className="text-sm font-bold text-stone-600 dark:text-stone-300">
            Chưa có hóa đơn học phí nào
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => {
            const remaining = Math.max(0, inv.total_amount - inv.paid_amount);
            const badge = STATUS_BADGE[inv.status] || STATUS_BADGE.pending!;
            const isPaid = inv.status === 'paid' || remaining === 0;

            return (
              <div
                key={inv.id}
                className="rounded-2xl border border-stone-200/80 bg-white p-4 sm:p-5 shadow-2xs dark:border-white/10 dark:bg-stone-900 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-black text-stone-900 dark:text-white">
                        {inv.invoice_number}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase',
                          badge.className
                        )}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      Ngày lập: {new Date(inv.issue_date).toLocaleDateString('vi-VN')} · Hạn đóng:{' '}
                      <strong>{new Date(inv.due_date).toLocaleDateString('vi-VN')}</strong>
                    </p>
                    {inv.items.length > 0 && (
                      <p className="mt-1 text-xs text-stone-600 dark:text-stone-300">
                        {inv.items.map((item) => item.description).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-stone-500">
                      Tổng: ₫{inv.total_amount.toLocaleString('vi-VN')}
                    </p>
                    {remaining > 0 ? (
                      <p className="text-base font-black text-rose-600 dark:text-rose-400">
                        Còn nợ: ₫{remaining.toLocaleString('vi-VN')}
                      </p>
                    ) : (
                      <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                        Đã đóng: ₫{inv.paid_amount.toLocaleString('vi-VN')}
                      </p>
                    )}
                  </div>
                </div>

                {!isPaid && (
                  <div className="flex justify-end pt-2 border-t border-stone-100 dark:border-white/5">
                    <button
                      type="button"
                      onClick={() => setQrInvoice(inv)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 px-4 py-2 text-xs font-black transition-all cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Quét mã VietQR đóng phí</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <VietQrModal
        open={Boolean(qrInvoice)}
        onClose={() => setQrInvoice(null)}
        invoiceNumber={qrInvoice?.invoice_number || ''}
        studentName={financeData?.student?.full_name || 'Học sinh'}
        studentCode={financeData?.student?.student_code}
        amount={qrInvoice ? Math.max(0, qrInvoice.total_amount - qrInvoice.paid_amount) : 0}
        bankInfo={bankInfo}
      />
    </div>
  );
}
