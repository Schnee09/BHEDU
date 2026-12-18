'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Layers,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import PageGuard from '@/components/PageGuard';
import { apiFetch } from '@/lib/api/client';
import type {
  TongHopBatchSummary,
  TongHopDryRunPreview,
  TongHopExecuteResult,
} from '@/lib/imports/tongHopImporter';

const DAY_LABELS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

type PreviewTab = 'overview' | 'issues' | 'duplicates' | 'entities' | 'invoices';

function formatCurrencyVnd(value: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ`;
}

export default function TongHopImportPage() {
  return (
    <PageGuard permissions={['students.import', 'classes.manage', 'enrollments.manage']} requireAll>
      <TongHopImportWorkspace />
    </PageGuard>
  );
}

function TongHopImportWorkspace() {
  const [file, setFile] = useState<File | null>(null);
  const [sheetUrl, setSheetUrl] = useState('');
  const [classFilterInput, setClassFilterInput] = useState('');
  const [teacherFilterInput, setTeacherFilterInput] = useState('');
  const [importInvoices, setImportInvoices] = useState(false);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{
    fileName: string;
    fileSize: number;
    preview: TongHopDryRunPreview;
  } | null>(null);
  const [executeResult, setExecuteResult] = useState<TongHopExecuteResult | null>(null);
  const [batches, setBatches] = useState<TongHopBatchSummary[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<PreviewTab>('overview');
  const [issueSeverityFilter, setIssueSeverityFilter] = useState<'all' | 'error' | 'warning'>(
    'all'
  );

  const refreshBatches = useCallback(async () => {
    setBatchesLoading(true);
    try {
      const res = await apiFetch('/api/admin/import/tong-hop/batches');
      if (res.ok) {
        const json = await res.json();
        setBatches(json.data?.batches || json.batches || []);
      }
    } catch {
      // keep existing list
    } finally {
      setBatchesLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadInitialBatches() {
      const res = await apiFetch('/api/admin/import/tong-hop/batches');
      if (!cancelled && res.ok) {
        const json = await res.json();
        setBatches(json.data?.batches || json.batches || []);
      }
    }
    void loadInitialBatches();
    return () => {
      cancelled = true;
    };
  }, []);

  const buildFormData = () => {
    const form = new FormData();
    if (file) {
      form.append('file', file);
    } else if (sheetUrl.trim()) {
      form.append('sheetUrl', sheetUrl.trim());
    }
    if (classFilterInput.trim()) form.append('classCodes', classFilterInput.trim());
    if (teacherFilterInput.trim()) form.append('teacherNames', teacherFilterInput.trim());
    if (importInvoices) form.append('importInvoices', 'true');
    return form;
  };

  const handlePreview = async (overrideClassFilter?: string) => {
    if (!file && !sheetUrl.trim()) {
      setErrorBanner('Vui lòng chọn file .xlsx hoặc nhập URL Google Sheet công khai.');
      return;
    }

    setErrorBanner(null);
    setExecuteResult(null);
    setPreviewLoading(true);
    try {
      const form = buildFormData();
      if (overrideClassFilter !== undefined) {
        form.set('classCodes', overrideClassFilter);
        setClassFilterInput(overrideClassFilter);
      }
      const res = await apiFetch('/api/admin/import/tong-hop/preview', {
        method: 'POST',
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Không thể xem trước dữ liệu Tong_Hop.');
      }
      setPreviewData(json.data || json);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi khi phân tích file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecutePilot = async () => {
    if (!previewData?.preview.summary.canExecute) return;
    setErrorBanner(null);
    setExecuting(true);
    try {
      const res = await apiFetch('/api/admin/import/tong-hop/execute', {
        method: 'POST',
        body: buildFormData(),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Không thể chạy import thử.');
      }
      setExecuteResult(json.data || json);
      await refreshBatches();
      await handlePreview();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi khi thực thi import thử.');
    } finally {
      setExecuting(false);
    }
  };

  const handleRollback = async (batchId: string) => {
    if (
      !window.confirm(
        `Xác nhận rollback toàn bộ dữ liệu mới được tạo bởi batch ${batchId}? Hành động này không xóa dữ liệu đã tồn tại trước batch.`
      )
    ) {
      return;
    }
    setErrorBanner(null);
    setRollingBackId(batchId);
    try {
      const res = await apiFetch(`/api/admin/import/tong-hop/batches/${batchId}/rollback`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Không thể rollback batch.');
      }
      await refreshBatches();
      if (file || sheetUrl.trim()) {
        await handlePreview();
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Lỗi khi rollback batch.');
    } finally {
      setRollingBackId(null);
    }
  };

  const toggleClassChip = (code: string) => {
    const current = classFilterInput
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const next = current.includes(code) ? current.filter((c) => c !== code) : [...current, code];
    setClassFilterInput(next.join(', '));
  };

  const preview = previewData?.preview;
  const filteredIssues = (preview?.issues || []).filter((i) =>
    issueSeverityFilter === 'all' ? true : i.severity === issueSeverityFilter
  );

  return (
    <main className="min-h-screen bg-stone-50 px-4 py-8 dark:bg-stone-950 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-5 dark:border-white/10">
          <div>
            <Link
              href="/dashboard/admin/import"
              className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-100"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Quay lại trung tâm nhập dữ liệu
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 sm:text-3xl">
              Import thử từ Tong_Hop_HP (Pilot Danh mục)
            </h1>
            <p className="mt-1.5 max-w-3xl text-sm text-stone-600 dark:text-stone-300">
              Kiểm tra chuẩn hóa SĐT, ngày tháng, mã học sinh, phát hiện trùng lặp và lọc theo 1–2
              lớp thử nghiệm trước khi ghi vào hệ thống. Tài khoản tạo mới ở trạng thái chờ kích
              hoạt; mọi đợt nhập đều có Batch ID để rollback.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300">
            <Layers className="h-4 w-4" aria-hidden="true" />
            Phạm vi Pilot: Giáo viên · Lớp · Lịch · Học sinh · Phụ huynh · Ghi danh
          </span>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>{errorBanner}</div>
          </div>
        )}

        {executeResult && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              Đã import thành công Batch ID:{' '}
              <code className="font-mono">{executeResult.batchId}</code>
            </div>
            <p className="mt-1 text-xs">
              Tạo mới: {executeResult.manifest.createdTeacherProfileIds.length} giáo viên,{' '}
              {executeResult.manifest.createdClassIds.length} lớp,{' '}
              {executeResult.manifest.createdTimetableSlotIds.length} slot lịch,{' '}
              {executeResult.manifest.createdStudentProfileIds.length} học sinh,{' '}
              {executeResult.manifest.createdParentProfileIds.length} phụ huynh,{' '}
              {executeResult.manifest.createdEnrollmentIds.length} ghi danh
              {(executeResult.manifest.createdInvoiceIds?.length || 0) > 0
                ? `, ${executeResult.manifest.createdInvoiceIds?.length} hóa đơn`
                : ''}
              . Dùng lại idempotent: {executeResult.manifest.reusedCounts.students} học sinh,{' '}
              {executeResult.manifest.reusedCounts.enrollments} ghi danh
              {(executeResult.manifest.reusedCounts.invoices || 0) > 0
                ? `, ${executeResult.manifest.reusedCounts.invoices} hóa đơn`
                : ''}
              .
            </p>
          </div>
        )}

        {/* Step 1: Source & Pilot Scope */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-stone-900">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            1. Nguồn dữ liệu & Phạm vi chạy thử
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="tong-hop-file"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Tải file Excel (.xlsx xuất từ Tong_Hop_HP)
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="tong-hop-file"
                  type="file"
                  accept=".xlsx"
                  onChange={(e) => {
                    const nextFile = e.target.files?.[0] || null;
                    setFile(nextFile);
                  }}
                  className="block w-full cursor-pointer rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-700 file:mr-3 file:rounded-md file:border-0 file:bg-stone-800 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white dark:border-white/15 dark:bg-stone-800 dark:text-stone-200"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="tong-hop-url"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Hoặc URL Google Sheet công khai (nếu chưa chọn file)
              </label>
              <input
                id="tong-hop-url"
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-teal-600 focus:outline-none dark:border-white/15 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="pilot-class-codes"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Lọc mã lớp chạy thử (cách nhau bởi dấu phẩy, để trống = toàn bộ)
              </label>
              <input
                id="pilot-class-codes"
                type="text"
                value={classFilterInput}
                onChange={(e) => setClassFilterInput(e.target.value)}
                placeholder="Ví dụ: 12L1, 10T1"
                className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-teal-600 focus:outline-none dark:border-white/15 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="pilot-teacher-names"
                className="mb-1.5 block text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Lọc theo giáo viên (tùy chọn)
              </label>
              <input
                id="pilot-teacher-names"
                type="text"
                value={teacherFilterInput}
                onChange={(e) => setTeacherFilterInput(e.target.value)}
                placeholder="Ví dụ: Cô Nguyệt"
                className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-teal-600 focus:outline-none dark:border-white/15 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>
          </div>

          {preview && preview.availableClasses.length > 0 && (
            <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-white/10 dark:bg-stone-800/50">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Chọn nhanh lớp pilot trong file ({preview.availableClasses.length} lớp)
              </p>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {preview.availableClasses.slice(0, 60).map((c) => {
                  const selected = classFilterInput
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .includes(c.classCode);
                  return (
                    <button
                      key={c.classCode}
                      type="button"
                      onClick={() => toggleClassChip(c.classCode)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-stone-300 bg-white text-stone-700 hover:border-teal-500 dark:border-white/15 dark:bg-stone-900 dark:text-stone-200'
                      }`}
                    >
                      {c.classCode} ({c.teacherName})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={previewLoading}
              onClick={() => void handlePreview()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white"
            >
              {previewLoading ? (
                <Upload className="h-4 w-4 animate-pulse" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              {previewLoading ? 'Đang phân tích & đối chiếu...' : 'Xem trước (Dry-Run)'}
            </button>

            {preview && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-medium text-stone-700 dark:border-white/10 dark:bg-stone-800 dark:text-stone-200">
                  <input
                    type="checkbox"
                    checked={importInvoices}
                    onChange={(e) => setImportInvoices(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-teal-600 focus:ring-teal-500"
                  />
                  Nhập kèm {preview.summary.invoicesToCreate} hóa đơn & công nợ mới
                </label>
                <button
                  type="button"
                  disabled={!preview.summary.canExecute || executing}
                  onClick={() => void handleExecutePilot()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {executing
                    ? 'Đang chạy Import thử...'
                    : `Chạy Import Pilot (${preview.classes.length} lớp)`}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Step 2: Dry-run Preview */}
        {preview && (
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-stone-900">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4 dark:border-white/10">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  2. Kết quả Xem trước — {previewData?.fileName}
                </h2>
                <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  SHA-256: <span className="font-mono">{preview.fileHash.slice(0, 16)}…</span> · Lỗi
                  chặn: <strong className="text-rose-600">{preview.summary.errorCount}</strong> ·
                  Cảnh báo:{' '}
                  <strong className="text-amber-600">{preview.summary.warningCount}</strong>
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['overview', 'Tổng quan & Công nợ tham khảo'],
                    ['issues', `Lỗi & Cảnh báo (${preview.issues.length})`],
                    ['duplicates', `Trùng HS & Phụ huynh (${preview.duplicateWarnings.length})`],
                    ['entities', `Lớp & Ghi danh (${preview.enrollments.length})`],
                    ['invoices', `Hóa đơn & Công nợ (${preview.invoices?.length || 0})`],
                  ] as const
                ).map(([tabKey, tabLabel]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setActiveTab(tabKey)}
                    className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      activeTab === tabKey
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300'
                    }`}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>
            </div>

            {activeTab === 'overview' && (
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    [
                      'Giáo viên',
                      preview.summary.teachersToCreate,
                      preview.summary.teachersToReuse,
                    ],
                    ['Lớp học', preview.summary.classesToCreate, preview.summary.classesToReuse],
                    ['Slot lịch', preview.summary.slotsToCreate, preview.summary.slotsToReuse],
                    ['Học sinh', preview.summary.studentsToCreate, preview.summary.studentsToReuse],
                    ['Phụ huynh', preview.summary.parentsToCreate, preview.summary.parentsToReuse],
                    [
                      'Ghi danh',
                      preview.summary.enrollmentsToCreate,
                      preview.summary.enrollmentsToReuse,
                    ],
                  ].map(([label, toCreate, toReuse]) => (
                    <div
                      key={String(label)}
                      className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 dark:border-white/10 dark:bg-stone-800/50"
                    >
                      <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                        {label}
                      </p>
                      <p className="mt-1 text-lg font-bold text-stone-900 dark:text-stone-100">
                        +{toCreate}{' '}
                        <span className="text-xs font-normal text-stone-500">
                          mới / {toReuse} dùng lại
                        </span>
                      </p>
                    </div>
                  ))}
                </div>

                {preview.financePreview.hasFinanceSheets && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
                      <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                      Số liệu học phí & công nợ tham khảo từ Sheet (chỉ đối chiếu, chưa ghi DB ở
                      bước Pilot)
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                      <div>
                        <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
                          Phải thu đã chốt ({preview.financePreview.approvedInvoiceCount} khoản)
                        </span>
                        <p className="font-bold text-stone-900 dark:text-stone-100">
                          {formatCurrencyVnd(preview.financePreview.totalApprovedTuition)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
                          Đã thu đã chốt ({preview.financePreview.confirmedPaymentCount} phiếu)
                        </span>
                        <p className="font-bold text-emerald-700 dark:text-emerald-300">
                          {formatCurrencyVnd(preview.financePreview.totalConfirmedCollected)}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-amber-800/80 dark:text-amber-300/80">
                          Công nợ ước tính còn lại
                        </span>
                        <p className="font-bold text-rose-700 dark:text-rose-300">
                          {formatCurrencyVnd(preview.financePreview.estimatedOutstanding)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'issues' && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-2">
                  {(['all', 'error', 'warning'] as const).map((sev) => (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => setIssueSeverityFilter(sev)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                        issueSeverityFilter === sev
                          ? 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900'
                          : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'
                      }`}
                    >
                      {sev === 'all' ? 'Tất cả' : sev === 'error' ? 'Lỗi chặn' : 'Cảnh báo'}
                    </button>
                  ))}
                </div>

                {filteredIssues.length === 0 ? (
                  <p className="py-6 text-center text-sm text-stone-500">
                    Không có lỗi hoặc cảnh báo nào trong phạm vi lọc.
                  </p>
                ) : (
                  <div className="max-h-96 overflow-auto rounded-xl border border-stone-200 dark:border-white/10">
                    <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                      <thead className="bg-stone-50 dark:bg-stone-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Mức độ</th>
                          <th className="px-3 py-2 font-semibold">Sheet / Dòng</th>
                          <th className="px-3 py-2 font-semibold">Trường</th>
                          <th className="px-3 py-2 font-semibold">Nguyên nhân</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                        {filteredIssues.slice(0, 200).map((issue, idx) => (
                          <tr key={`${issue.code}-${issue.row}-${idx}`}>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex rounded px-2 py-0.5 font-semibold ${
                                  issue.severity === 'error'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                }`}
                              >
                                {issue.severity === 'error' ? 'Lỗi' : 'Cảnh báo'}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono">
                              {issue.sheet} #{issue.row}
                            </td>
                            <td className="px-3 py-2">{issue.field}</td>
                            <td className="px-3 py-2 text-stone-700 dark:text-stone-300">
                              {issue.message}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'duplicates' && (
              <div className="mt-4 space-y-4">
                {preview.duplicateWarnings.length === 0 ? (
                  <p className="py-6 text-center text-sm text-stone-500">
                    Không phát hiện học sinh nghi trùng trong file hoặc cơ sở dữ liệu.
                  </p>
                ) : (
                  <div className="max-h-96 overflow-auto rounded-xl border border-stone-200 dark:border-white/10">
                    <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                      <thead className="bg-stone-50 dark:bg-stone-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Nguồn</th>
                          <th className="px-3 py-2 font-semibold">Mã HS / Dòng</th>
                          <th className="px-3 py-2 font-semibold">Họ và tên</th>
                          <th className="px-3 py-2 font-semibold">Phân loại</th>
                          <th className="px-3 py-2 font-semibold">Đối chiếu DB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                        {preview.duplicateWarnings.map((dup, idx) => (
                          <tr key={`${dup.studentCode}-${idx}`}>
                            <td className="px-3 py-2">
                              {dup.source === 'in_file' ? 'Trong file' : 'Trong DB'}
                            </td>
                            <td className="px-3 py-2 font-mono">
                              {dup.studentCode} (#{dup.rowNumber})
                            </td>
                            <td className="px-3 py-2 font-medium">{dup.fullName}</td>
                            <td className="px-3 py-2">
                              {dup.isLikelySibling ? (
                                <span className="rounded bg-blue-100 px-2 py-0.5 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">
                                  Cùng SĐT phụ huynh (anh/chị/em)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                  Nghi trùng ({dup.reasons.join(', ')})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-stone-600 dark:text-stone-300">
                              {dup.existingCode || dup.existingName
                                ? `${dup.existingCode || ''} — ${dup.existingName || ''}`
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'entities' && (
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="max-h-96 overflow-auto rounded-xl border border-stone-200 dark:border-white/10">
                  <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                    <thead className="bg-stone-50 dark:bg-stone-800">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Lớp</th>
                        <th className="px-3 py-2 font-semibold">Môn / GV</th>
                        <th className="px-3 py-2 font-semibold">Lịch chuẩn hóa</th>
                        <th className="px-3 py-2 font-semibold">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                      {preview.classes.map((item) => (
                        <tr key={item.record.classCode}>
                          <td className="px-3 py-2 font-mono font-semibold">
                            {item.record.classCode}
                          </td>
                          <td className="px-3 py-2">
                            {item.record.subjectName} · {item.record.teacherDisplayName}
                          </td>
                          <td className="px-3 py-2">
                            {item.record.daysOfWeek.map((d) => DAY_LABELS[d]).join(', ')}{' '}
                            {item.record.startTime && item.record.endTime
                              ? `${item.record.startTime}-${item.record.endTime}`
                              : 'Chưa đủ giờ'}
                          </td>
                          <td className="px-3 py-2">
                            {item.action === 'reuse' ? 'Dùng lại' : 'Tạo mới'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="max-h-96 overflow-auto rounded-xl border border-stone-200 dark:border-white/10">
                  <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                    <thead className="bg-stone-50 dark:bg-stone-800">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Học sinh</th>
                        <th className="px-3 py-2 font-semibold">Lớp</th>
                        <th className="px-3 py-2 font-semibold">Hiệu lực</th>
                        <th className="px-3 py-2 font-semibold">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                      {preview.enrollments.slice(0, 150).map((item) => (
                        <tr
                          key={`${item.record.studentCode}-${item.record.classCode}-${item.record.rowNumber}`}
                        >
                          <td className="px-3 py-2">
                            <span className="font-mono">{item.record.studentCode}</span> ·{' '}
                            {item.record.studentName}
                          </td>
                          <td className="px-3 py-2 font-mono">{item.record.classCode}</td>
                          <td className="px-3 py-2">
                            {item.record.enrollmentDate}
                            {item.record.endDate ? ` -> ${item.record.endDate}` : ''} (
                            {item.record.rawStatus})
                          </td>
                          <td className="px-3 py-2">
                            {item.action === 'reuse' ? 'Đã có (bỏ qua)' : 'Tạo ghi danh'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'invoices' && (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-stone-600 dark:text-stone-300">
                  Mỗi khoản đã chốt ở <code>PROD LẬP HỌC PHÍ</code> được đối chiếu với phiếu đã thu
                  tại <code>PROD THU TIỀN</code>: {preview.summary.invoicesToCreate} khoản mới,{' '}
                  {preview.summary.invoicesToReuse} khoản đã tồn tại,{' '}
                  {preview.summary.openDebtCount} khoản còn công nợ (tổng{' '}
                  {formatCurrencyVnd(preview.summary.totalRemainingDebt)}).
                </p>
                {(preview.invoices || []).length === 0 ? (
                  <p className="py-6 text-center text-sm text-stone-500">
                    Không có khoản học phí đã chốt nào trong phạm vi lọc.
                  </p>
                ) : (
                  <div className="max-h-96 overflow-auto rounded-xl border border-stone-200 dark:border-white/10">
                    <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                      <thead className="bg-stone-50 dark:bg-stone-800">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Mã khoản</th>
                          <th className="px-3 py-2 font-semibold">Kỳ / Lớp</th>
                          <th className="px-3 py-2 font-semibold">Học sinh</th>
                          <th className="px-3 py-2 font-semibold">Phải thu</th>
                          <th className="px-3 py-2 font-semibold">Đã thu</th>
                          <th className="px-3 py-2 font-semibold">Còn nợ</th>
                          <th className="px-3 py-2 font-semibold">Hành động</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                        {preview.invoices.slice(0, 100).map((item) => (
                          <tr key={item.record.itemCode}>
                            <td className="px-3 py-2 font-mono">{item.record.itemCode}</td>
                            <td className="px-3 py-2">
                              {item.record.billingMonth} ·{' '}
                              <span className="font-mono">{item.record.classCode}</span>
                            </td>
                            <td className="px-3 py-2">
                              <span className="font-mono">{item.record.studentCode}</span> ·{' '}
                              {item.record.studentName}
                            </td>
                            <td className="px-3 py-2">
                              {formatCurrencyVnd(item.record.totalAmount)}
                            </td>
                            <td className="px-3 py-2 text-emerald-700 dark:text-emerald-300">
                              {formatCurrencyVnd(item.record.paidAmount)}
                            </td>
                            <td className="px-3 py-2 font-semibold text-rose-700 dark:text-rose-300">
                              {formatCurrencyVnd(item.record.remainingDebt)}
                            </td>
                            <td className="px-3 py-2">
                              {item.action === 'reuse' ? 'Đã có (bỏ qua)' : 'Tạo hóa đơn'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Step 3: Batch Traceability & Rollback */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-stone-900">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-stone-500" aria-hidden="true" />
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                3. Lịch sử Batch Import & Rollback
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void refreshBatches()}
              disabled={batchesLoading}
              className="min-h-10 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-white/15 dark:text-stone-200"
            >
              Làm mới
            </button>
          </div>

          {batches.length === 0 ? (
            <p className="mt-4 text-sm text-stone-500">Chưa có batch import Tong_Hop nào.</p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 dark:border-white/10">
              <table className="min-w-full divide-y divide-stone-200 text-left text-xs dark:divide-white/10">
                <thead className="bg-stone-50 dark:bg-stone-800">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Batch ID</th>
                    <th className="px-3 py-2 font-semibold">File / Phạm vi</th>
                    <th className="px-3 py-2 font-semibold">Trạng thái</th>
                    <th className="px-3 py-2 font-semibold">Đã tạo</th>
                    <th className="px-3 py-2 font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2 font-mono">{b.id}</td>
                      <td className="px-3 py-2">
                        <div>{b.fileName || 'Tong_Hop'}</div>
                        <div className="text-stone-500">
                          {b.manifest?.filters.classCodes?.length
                            ? `Lớp: ${b.manifest.filters.classCodes.join(', ')}`
                            : 'Toàn bộ file'}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            b.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : b.status === 'cancelled'
                                ? 'bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-300'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {b.status === 'completed'
                            ? 'Hoàn tất'
                            : b.status === 'cancelled'
                              ? 'Đã rollback'
                              : b.status}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {b.manifest
                          ? `${b.manifest.createdClassIds.length} lớp, ${b.manifest.createdStudentProfileIds.length} HS, ${b.manifest.createdEnrollmentIds.length} ghi danh${(b.manifest.createdInvoiceIds?.length || 0) > 0 ? `, ${b.manifest.createdInvoiceIds?.length} HĐ` : ''}`
                          : `${b.successCount} mục`}
                      </td>
                      <td className="px-3 py-2">
                        {b.status === 'completed' && b.manifest && (
                          <button
                            type="button"
                            disabled={rollingBackId === b.id}
                            onClick={() => void handleRollback(b.id)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            {rollingBackId === b.id ? 'Đang rollback...' : 'Rollback'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
