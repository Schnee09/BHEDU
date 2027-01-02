'use client';

import { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import Icons from '@/components/ui/Icons';
import { Button } from '@/components/ui';
import PageGuard from '@/components/PageGuard';
import ReceivePaymentDialog from '@/components/finance/ReceivePaymentDialog';
import BankStatementImportDialog from '@/components/finance/BankStatementImportDialog';
import BankReconciliationPanel from '@/components/finance/BankReconciliationPanel';
import FinanceOverviewTab from '@/components/finance/FinanceOverviewTab';
import FinanceInvoicesTab from '@/components/finance/FinanceInvoicesTab';
import FinancePaymentsTab from '@/components/finance/FinancePaymentsTab';
import FinanceReportsTab from '@/components/finance/FinanceReportsTab';
import VietQrModal, { type CenterBankInfo } from '@/components/finance/VietQrModal';
import PaymentReceiptModal from '@/components/finance/PaymentReceiptModal';
import BatchTuitionNoticeModal from '@/components/finance/BatchTuitionNoticeModal';
import SendTuitionReminderModal from '@/components/finance/SendTuitionReminderModal';
import TuitionReminderSettingsModal from '@/components/finance/TuitionReminderSettingsModal';
import BankSettingsModal from '@/components/finance/BankSettingsModal';
import { buildZaloTuitionMessage } from '@/lib/finance/tuitionNotice';
import {
  BulkGenerateInvoicesModal,
  CancelInvoiceModal,
  RecordInvoicePaymentModal,
  RefundPaymentModal,
} from '@/components/finance/FinanceModals';
import type {
  AcademicYear,
  ClassOption,
  Invoice,
  OverviewStats,
  PaginationMeta,
  PaymentMethodOption,
  PaymentRecord,
} from '@/components/finance/types';
import { useFetch } from '@/hooks/useFetch';
import { usePermissions } from '@/hooks/usePermissions';
import { resolveFinanceAcademicYear } from '@/lib/finance/academicYear';
import { useIsClient } from '@/hooks/useIsClient';

export default function FinanceDashboardPage() {
  return (
    <PageGuard permissions="finance.view">
      <FinanceDashboardContent />
    </PageGuard>
  );
}

function FinanceDashboardContent() {
  const { can } = usePermissions();
  const canManage = can('finance.manage');
  const canRefund = can('finance.refund');
  const mounted = useIsClient();
  const payIdempotencyKeyRef = useRef<string | null>(null);
  const refundIdempotencyKeyRef = useRef<string | null>(null);
  const createIdempotencyKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `fin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const [selectedYearOverride, setSelectedYear] = useState('');
  const [activeTab, setActiveTab] = useState<
    'overview' | 'invoices' | 'payments' | 'reconciliation' | 'reports'
  >('overview');

  // Invoice filters
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [invoicePage, setInvoicePage] = useState(1);

  // Dialog states
  const [showBulkGenModal, setShowBulkGenModal] = useState(false);
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkMonth, setBulkMonth] = useState('');
  const [bulkDueDate, setBulkDueDate] = useState('');
  const [bulkAmount, setBulkAmount] = useState('');
  const [bulkDesc, setBulkDesc] = useState('');
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);

  const [showPayModal, setShowPayModal] = useState(false);
  const [showReceivePayment, setShowReceivePayment] = useState(false);
  const [showStatementImport, setShowStatementImport] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [isSubmittingPay, setIsSubmittingPay] = useState(false);
  const [paymentPage, setPaymentPage] = useState(1);
  const [refundPayment, setRefundPayment] = useState<PaymentRecord | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);

  const [cancelTargetInvoice, setCancelTargetInvoice] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  const [qrInvoice, setQrInvoice] = useState<Invoice | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [showBatchPrint, setShowBatchPrint] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [showReminderSettings, setShowReminderSettings] = useState(false);
  const [showBankSettings, setShowBankSettings] = useState(false);

  // Fetch lookups
  const { data: yearsRes } = useFetch<{ success: boolean; data: AcademicYear[] }>(
    '/api/admin/academic-years'
  );
  const { data: classesRes } = useFetch<{ success: boolean; data: ClassOption[] }>(
    activeTab === 'invoices' || showBulkGenModal ? '/api/classes?limit=100' : ''
  );
  const { data: paymentMethodsRes } = useFetch<{
    success: boolean;
    data: PaymentMethodOption[];
  }>(showPayModal || showReceivePayment ? '/api/admin/finance/payment-methods' : '');
  const { data: settingsRes, refetch: refetchSettings } = useFetch<{
    success?: boolean;
    settings?: Record<string, string>;
    data?: Array<{ key: string; value: string }>;
  }>('/api/settings');
  const paymentMethods = paymentMethodsRes?.data || [];

  const bankInfo = useMemo<CenterBankInfo>(() => {
    const map = new Map<string, string>();
    if (settingsRes?.settings && typeof settingsRes.settings === 'object') {
      for (const [k, v] of Object.entries(settingsRes.settings)) {
        if (typeof v === 'string') map.set(k, v.trim());
      }
    }
    if (Array.isArray(settingsRes?.data)) {
      for (const row of settingsRes.data) {
        if (typeof row?.key === 'string' && typeof row?.value === 'string') {
          map.set(row.key, row.value.trim());
        }
      }
    }
    return {
      bankName: map.get('bank_name') || '',
      bankBranch: map.get('bank_branch') || '',
      accountNumber: map.get('bank_account_number') || '',
      accountHolder: map.get('bank_account_holder') || '',
    };
  }, [settingsRes]);

  const years = useMemo(() => yearsRes?.data || [], [yearsRes]);
  const classes = classesRes?.data || [];
  const selectedYear = useMemo(
    () => resolveFinanceAcademicYear(years, selectedYearOverride),
    [selectedYearOverride, years]
  );

  // Fetch overview stats
  const {
    data: overviewRes,
    loading: overviewLoading,
    refetch: refetchOverview,
  } = useFetch<OverviewStats>(
    selectedYear ? `/api/admin/finance/overview?academic_year_id=${selectedYear}` : ''
  );
  const stats = overviewRes || {
    totalInvoiced: 0,
    totalPaid: 0,
    totalDebt: 0,
    paymentRate: 0,
    totalInvoicesCount: 0,
    paidInvoicesCount: 0,
    pendingInvoicesCount: 0,
    overdueInvoicesCount: 0,
  };

  // Fetch invoices list
  const invoiceQuery = new URLSearchParams({
    page: String(invoicePage),
    limit: '15',
    ...(selectedYear && { academic_year_id: selectedYear }),
    ...(invoiceSearch && { search: invoiceSearch }),
    ...(selectedClass && { class_id: selectedClass }),
    ...(selectedStatus && { status: selectedStatus }),
    ...(selectedMonth && { month: `${selectedMonth}-01` }),
  }).toString();

  const {
    data: invoicesRes,
    loading: invoicesLoading,
    refetch: refetchInvoices,
  } = useFetch<{
    success: boolean;
    data: Invoice[];
    pagination: PaginationMeta;
  }>(
    selectedYear && (activeTab === 'invoices' || showBatchPrint)
      ? `/api/admin/finance/invoices?${invoiceQuery}`
      : ''
  );

  const invoices = invoicesRes?.data || [];
  const pagination = invoicesRes?.pagination || { total: 0, page: 1, pageSize: 15, totalPages: 1 };

  const {
    data: paymentsRes,
    loading: paymentsLoading,
    refetch: refetchPayments,
  } = useFetch<{
    success: boolean;
    data: PaymentRecord[];
    pagination: PaginationMeta;
  }>(
    selectedYear && activeTab === 'payments'
      ? `/api/admin/finance/payments?academic_year_id=${selectedYear}&page=${paymentPage}&limit=20`
      : ''
  );
  const payments = paymentsRes?.data || [];
  const paymentPagination = paymentsRes?.pagination || {
    total: 0,
    page: 1,
    pageSize: 20,
    totalPages: 1,
  };

  const refreshAll = () => {
    refetchOverview();
    refetchInvoices();
    refetchPayments();
  };

  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    if (!bulkClassId || !bulkMonth || !bulkDueDate) return;

    setIsSubmittingBulk(true);
    try {
      const res = await fetch('/api/admin/finance/invoices/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_id: bulkClassId,
          academic_year_id: selectedYear,
          month: `${bulkMonth}-01`,
          due_date: bulkDueDate,
          amount: bulkAmount ? Number(bulkAmount) : undefined,
          description: bulkDesc || undefined,
        }),
      });

      const data = await res.json();
      if (data.success) {
        toast.success(`Tạo thành công ${data.data.generatedCount} hóa đơn học phí!`);
        setShowBulkGenModal(false);
        setBulkClassId('');
        setBulkMonth('');
        setBulkDueDate('');
        setBulkAmount('');
        setBulkDesc('');
        refreshAll();
      } else {
        toast.error(data.error || 'Không thể tạo hóa đơn hàng loạt');
      }
    } catch (err) {
      console.error(err);
      toast.error('Đã xảy ra lỗi kết nối');
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  const handleOpenPayModal = (invoice: Invoice) => {
    if (!canManage) return;

    payIdempotencyKeyRef.current = null;
    setSelectedInvoice(invoice);
    setPayAmount(String(invoice.total_amount - invoice.paid_amount));
    setPayMethod('');
    setPayRef('');
    setPayNotes('');
    setShowPayModal(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isSubmittingPay) return;
    if (!selectedInvoice || !payAmount || !payMethod) return;

    if (!payIdempotencyKeyRef.current) {
      payIdempotencyKeyRef.current = createIdempotencyKey();
    }
    const idempotencyKey = payIdempotencyKeyRef.current;

    setIsSubmittingPay(true);
    try {
      const res = await fetch(`/api/admin/finance/invoices/${selectedInvoice.id}/pay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          amount: Number(payAmount),
          payment_method_id: payMethod,
          reference_number: payRef || null,
          notes: payNotes || null,
          idempotency_key: idempotencyKey,
        }),
      });

      const data = await res.json();
      if (data.success) {
        payIdempotencyKeyRef.current = null;
        toast.success('Ghi nhận thanh toán hóa đơn thành công!');
        setShowPayModal(false);
        setSelectedInvoice(null);
        refreshAll();
      } else {
        toast.error(data.error || 'Không thể ghi nhận thanh toán');
      }
    } catch (err) {
      console.error(err);
      toast.error('Đã xảy ra lỗi kết nối');
    } finally {
      setIsSubmittingPay(false);
    }
  };

  const handleOpenRefund = (payment: PaymentRecord) => {
    if (!canRefund) return;

    refundIdempotencyKeyRef.current = null;
    setRefundPayment(payment);
    setRefundAmount(String(Number(payment.amount) - Number(payment.refunded_amount || 0)));
    setRefundReason('');
  };

  const handleRefund = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!refundPayment || isSubmittingRefund) return;
    if (!refundIdempotencyKeyRef.current) {
      refundIdempotencyKeyRef.current = createIdempotencyKey();
    }
    const idempotencyKey = refundIdempotencyKeyRef.current;

    setIsSubmittingRefund(true);
    try {
      const response = await fetch(`/api/admin/finance/payments/${refundPayment.id}/refund`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          amount: Number(refundAmount),
          reason: refundReason,
          idempotency_key: idempotencyKey,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Không thể hoàn tiền');
      refundIdempotencyKeyRef.current = null;
      setRefundPayment(null);
      toast.success('Đã hoàn tiền phiếu thu thành công');
      refreshAll();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể hoàn tiền');
    } finally {
      setIsSubmittingRefund(false);
    }
  };

  const handleOpenCancelInvoice = (invoice: Invoice) => {
    if (!canManage) return;
    setCancelTargetInvoice(invoice);
    setCancelReason('');
  };

  const handleConfirmCancelInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManage || !cancelTargetInvoice || isSubmittingCancel) return;
    const trimmedReason = cancelReason.trim();
    if (trimmedReason.length < 3) {
      toast.error('Vui lòng nhập lý do hủy tối thiểu 3 ký tự');
      return;
    }

    setIsSubmittingCancel(true);
    try {
      const response = await fetch(`/api/admin/finance/invoices/${cancelTargetInvoice.id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: trimmedReason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        toast.error(result.error || 'Không thể hủy hóa đơn');
        return;
      }
      toast.success(`Đã hủy hóa đơn ${cancelTargetInvoice.invoice_number}`);
      setCancelTargetInvoice(null);
      setCancelReason('');
      refreshAll();
    } catch (error) {
      console.error(error);
      toast.error('Đã xảy ra lỗi kết nối khi hủy hóa đơn');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const handleCopyZaloTuition = async (inv: Invoice) => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://bhedu.vercel.app';
    const selectedClassObj = classes.find((c) => c.id === selectedClass);
    const msg = buildZaloTuitionMessage({
      invoice: inv,
      className: selectedClassObj?.name,
      bankInfo,
      origin,
    });

    try {
      await navigator.clipboard.writeText(msg);
      toast.success('Đã sao chép tin nhắn Zalo thông báo học phí!');
    } catch {
      toast.error('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-5 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 bg-emerald-600 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-600/20">
              <Icons.Finance className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
            </div>
            <h1 className="!text-xl sm:!text-2xl lg:!text-3xl font-black text-stone-900 dark:text-white uppercase tracking-tight leading-tight">
              Quản lý Tài chính & Học phí
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 max-w-3xl">
            Trung tâm Giáo dục Bùi Hoàng: Quản lý học phí học sinh, phát hành phiếu báo hằng tháng,
            đối soát sao kê và báo cáo công nợ.
          </p>
        </div>

        {/* Dropdowns & Actions */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          <select
            aria-label="Chọn năm học"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="col-span-2 sm:col-span-1 w-full sm:w-auto pl-3.5 pr-9 py-2 min-h-[42px] bg-white/80 dark:bg-stone-900/80 border border-stone-200 dark:border-white/10 rounded-xl text-xs sm:text-sm font-bold focus:outline-none"
          >
            {years.map((y) => (
              <option key={y.id} value={y.id}>
                Năm học {y.name}
              </option>
            ))}
          </select>

          {canManage && (
            <>
              <Button
                onClick={() => setShowStatementImport(true)}
                variant="outline"
                className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icons.Upload className="w-4 h-4 shrink-0" />
                Nhập sao kê
              </Button>

              <Button
                onClick={() => setShowReceivePayment(true)}
                className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] bg-amber-500 hover:bg-amber-400 text-stone-950 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icons.Finance className="w-4 h-4 shrink-0" />
                Ghi nhận khoản thu
              </Button>

              <Button
                onClick={() => setShowBulkGenModal(true)}
                className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icons.Add className="w-4 h-4 shrink-0" />
                Tạo phiếu báo tháng
              </Button>

              <a href="/dashboard/admin/finance/tuition-matrix" className="w-full sm:w-auto">
                <Button className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] bg-stone-900 dark:bg-white text-white dark:text-stone-900 hover:opacity-90 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap">
                  <Icons.Layout className="w-4 h-4 shrink-0" />
                  Học phí theo lớp
                </Button>
              </a>

              <Button
                onClick={() => setShowBankSettings(true)}
                variant="outline"
                className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icons.Settings className="w-4 h-4 shrink-0" />
                Cài đặt VietQR
              </Button>

              <Button
                onClick={() => setShowReminderSettings(true)}
                variant="outline"
                className="w-full sm:w-auto justify-center px-3 sm:px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Icons.Notifications className="w-4 h-4 shrink-0" />
                Cài đặt nhắc học phí
              </Button>
            </>
          )}
        </div>
      </div>

      {canManage && (
        <>
          <ReceivePaymentDialog
            open={showReceivePayment}
            academicYearId={selectedYear}
            paymentMethods={paymentMethods}
            onClose={() => setShowReceivePayment(false)}
            onSuccess={refreshAll}
          />
          <BankStatementImportDialog
            open={showStatementImport}
            onClose={() => setShowStatementImport(false)}
            onSuccess={refreshAll}
          />
        </>
      )}

      {/* Tabs */}
      <div className="relative">
        <div
          className="flex gap-1 sm:gap-4 overflow-x-auto no-scrollbar border-b border-stone-200 dark:border-white/10 -mx-1 px-1"
          role="tablist"
          aria-label="Các mục quản lý tài chính"
        >
          <button
            onClick={() => setActiveTab('overview')}
            className={`whitespace-nowrap shrink-0 pb-3 px-2.5 sm:px-2 font-bold text-xs sm:text-sm uppercase tracking-wider border-b-2 transition-all ${
              activeTab === 'overview'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Tổng quan
          </button>
          <button
            onClick={() => setActiveTab('invoices')}
            className={`whitespace-nowrap shrink-0 pb-3 px-2.5 sm:px-2 font-bold text-xs sm:text-sm uppercase tracking-wider border-b-2 transition-all ${
              activeTab === 'invoices'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Phiếu báo HP
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`whitespace-nowrap shrink-0 pb-3 px-2.5 sm:px-2 font-bold text-xs sm:text-sm uppercase tracking-wider border-b-2 transition-all ${
              activeTab === 'payments'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Biên nhận
          </button>
          <button
            onClick={() => setActiveTab('reconciliation')}
            className={`whitespace-nowrap shrink-0 pb-3 px-2.5 sm:px-2 font-bold text-xs sm:text-sm uppercase tracking-wider border-b-2 transition-all ${
              activeTab === 'reconciliation'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Đối soát
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`whitespace-nowrap shrink-0 pb-3 px-2.5 sm:px-2 font-bold text-xs sm:text-sm uppercase tracking-wider border-b-2 transition-all ${
              activeTab === 'reports'
                ? 'border-emerald-600 text-emerald-600'
                : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            Báo cáo &amp; Sổ thu
          </button>
        </div>
        <div
          className="pointer-events-none sm:hidden absolute right-0 top-0 bottom-px w-8 bg-gradient-to-l from-stone-50 dark:from-[#0e0c0a] to-transparent"
          aria-hidden="true"
        />
      </div>

      {activeTab === 'overview' ? (
        <FinanceOverviewTab
          academicYearId={selectedYear}
          stats={stats}
          loading={overviewLoading || !overviewRes}
          mounted={mounted}
          onOpenReconciliation={() => setActiveTab('reconciliation')}
          onOpenPayments={() => setActiveTab('payments')}
          onOpenOverdueInvoices={() => {
            setSelectedStatus('overdue');
            setActiveTab('invoices');
          }}
        />
      ) : activeTab === 'invoices' ? (
        <FinanceInvoicesTab
          classes={classes}
          invoices={invoices}
          pagination={pagination}
          loading={invoicesLoading}
          invoicePage={invoicePage}
          invoiceSearch={invoiceSearch}
          selectedClass={selectedClass}
          selectedStatus={selectedStatus}
          selectedMonth={selectedMonth}
          canManage={canManage}
          onSearchChange={setInvoiceSearch}
          onClassChange={setSelectedClass}
          onStatusChange={setSelectedStatus}
          onMonthChange={setSelectedMonth}
          onResetFilters={() => {
            setInvoiceSearch('');
            setSelectedClass('');
            setSelectedStatus('');
            setSelectedMonth('');
            setInvoicePage(1);
          }}
          onPageChange={setInvoicePage}
          onCopyZalo={handleCopyZaloTuition}
          onOpenQr={setQrInvoice}
          onOpenBatchPrint={() => setShowBatchPrint(true)}
          onOpenReminder={() => setShowReminderModal(true)}
          onOpenPayModal={handleOpenPayModal}
          onCancelInvoice={handleOpenCancelInvoice}
        />
      ) : activeTab === 'payments' ? (
        <FinancePaymentsTab
          payments={payments}
          pagination={paymentPagination}
          loading={paymentsLoading}
          paymentPage={paymentPage}
          canRefund={canRefund}
          onPageChange={setPaymentPage}
          onOpenRefund={handleOpenRefund}
          onOpenReceipt={setReceiptPayment}
        />
      ) : activeTab === 'reconciliation' ? (
        <BankReconciliationPanel canManage={canManage} />
      ) : (
        <FinanceReportsTab academicYearId={selectedYear} />
      )}

      {canManage && (
        <BulkGenerateInvoicesModal
          open={showBulkGenModal}
          classes={classes}
          bulkClassId={bulkClassId}
          bulkMonth={bulkMonth}
          bulkDueDate={bulkDueDate}
          bulkAmount={bulkAmount}
          bulkDesc={bulkDesc}
          isSubmitting={isSubmittingBulk}
          onClassChange={setBulkClassId}
          onMonthChange={setBulkMonth}
          onDueDateChange={setBulkDueDate}
          onAmountChange={setBulkAmount}
          onDescChange={setBulkDesc}
          onClose={() => setShowBulkGenModal(false)}
          onSubmit={handleBulkGenerate}
        />
      )}

      {canManage && showPayModal && (
        <RecordInvoicePaymentModal
          invoice={selectedInvoice}
          paymentMethods={paymentMethods}
          payAmount={payAmount}
          payMethod={payMethod}
          payRef={payRef}
          payNotes={payNotes}
          isSubmitting={isSubmittingPay}
          onAmountChange={setPayAmount}
          onMethodChange={setPayMethod}
          onRefChange={setPayRef}
          onNotesChange={setPayNotes}
          onCopyZalo={handleCopyZaloTuition}
          onClose={() => {
            setShowPayModal(false);
            setSelectedInvoice(null);
          }}
          onSubmit={handleRecordPayment}
        />
      )}

      {canRefund && (
        <RefundPaymentModal
          payment={refundPayment}
          refundAmount={refundAmount}
          refundReason={refundReason}
          isSubmitting={isSubmittingRefund}
          onAmountChange={setRefundAmount}
          onReasonChange={setRefundReason}
          onClose={() => setRefundPayment(null)}
          onSubmit={handleRefund}
        />
      )}

      {canManage && (
        <CancelInvoiceModal
          invoice={cancelTargetInvoice}
          reason={cancelReason}
          isSubmitting={isSubmittingCancel}
          onReasonChange={setCancelReason}
          onClose={() => setCancelTargetInvoice(null)}
          onSubmit={handleConfirmCancelInvoice}
        />
      )}

      <VietQrModal
        open={Boolean(qrInvoice)}
        onClose={() => setQrInvoice(null)}
        invoiceNumber={qrInvoice?.invoice_number || ''}
        studentName={qrInvoice?.student?.full_name || 'Học sinh'}
        studentCode={qrInvoice?.student?.student_code}
        amount={qrInvoice ? Math.max(0, qrInvoice.total_amount - qrInvoice.paid_amount) : 0}
        bankInfo={bankInfo}
      />

      <PaymentReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />

      <BatchTuitionNoticeModal
        isOpen={showBatchPrint}
        onClose={() => setShowBatchPrint(false)}
        academicYearId={selectedYear}
        classId={selectedClass}
        classNameLabel={classes.find((c) => c.id === selectedClass)?.name}
        month={selectedMonth}
        search={invoiceSearch}
        bankInfo={bankInfo}
      />

      {canManage && (
        <SendTuitionReminderModal
          isOpen={showReminderModal}
          onClose={() => setShowReminderModal(false)}
          academicYearId={selectedYear}
          classId={selectedClass}
          classNameLabel={classes.find((c) => c.id === selectedClass)?.name}
          month={selectedMonth}
          onOpenSettings={() => {
            setShowReminderModal(false);
            setShowReminderSettings(true);
          }}
        />
      )}

      {canManage && (
        <TuitionReminderSettingsModal
          isOpen={showReminderSettings}
          onClose={() => setShowReminderSettings(false)}
        />
      )}

      {canManage && (
        <BankSettingsModal
          isOpen={showBankSettings}
          initialBankInfo={bankInfo}
          onClose={() => setShowBankSettings(false)}
          onSaved={() => {
            refetchSettings();
          }}
        />
      )}
    </div>
  );
}
