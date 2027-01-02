'use client';

import { useMemo, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { useFetch } from '@/hooks/useFetch';
import {
  buildClassRevenueCsv,
  buildTeacherRevenueCsv,
  type ClassRevenueSummary,
} from '@/lib/finance/classRevenueReport';
import { buildTuitionLedgerCsv, type TuitionLedgerResult } from '@/lib/finance/tuitionLedger';

interface FinanceReportsTabProps {
  academicYearId: string;
}

type ReportTabMode = 'class' | 'teacher' | 'ledger';

export default function FinanceReportsTab({ academicYearId }: FinanceReportsTabProps) {
  const [month, setMonth] = useState('');
  const [groupBy, setGroupBy] = useState<ReportTabMode>('class');
  const [search, setSearch] = useState('');

  const summaryUrl = useMemo(() => {
    if (!academicYearId || groupBy === 'ledger') return '';
    const params = new URLSearchParams({ academic_year_id: academicYearId });
    if (month) params.set('month', month);
    return `/api/admin/finance/class-summary?${params.toString()}`;
  }, [academicYearId, month, groupBy]);

  const ledgerUrl = useMemo(() => {
    if (groupBy !== 'ledger' || (!academicYearId && !month)) return '';
    const params = new URLSearchParams();
    if (academicYearId) params.set('academic_year_id', academicYearId);
    if (month) params.set('month', month);
    return `/api/admin/finance/ledger?${params.toString()}`;
  }, [academicYearId, month, groupBy]);

  const { data: res, loading: summaryLoading } = useFetch<{
    success: boolean;
    data: ClassRevenueSummary & { month: string | null };
  }>(summaryUrl);

  const {
    data: ledgerRes,
    loading: ledgerLoading,
    error: ledgerError,
  } = useFetch<{
    success: boolean;
    data: TuitionLedgerResult & { month: string | null; periodLabel: string; csv: string };
  }>(ledgerUrl);

  const summary = res?.data;
  const ledger = ledgerRes?.data;
  const loading = groupBy === 'ledger' ? ledgerLoading : summaryLoading;

  const filteredClasses = useMemo(() => {
    const rows = summary?.byClass || [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.className.toLowerCase().includes(q) || r.teacherName.toLowerCase().includes(q)
    );
  }, [summary?.byClass, search]);

  const filteredTeachers = useMemo(() => {
    const rows = summary?.byTeacher || [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.teacherName.toLowerCase().includes(q));
  }, [summary?.byTeacher, search]);

  const filteredLedgerRows = useMemo(() => {
    const rows = ledger?.rows || [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.studentCode.toLowerCase().includes(q) ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.referenceNumber.toLowerCase().includes(q) ||
        r.invoiceNumbers.toLowerCase().includes(q)
    );
  }, [ledger?.rows, search]);

  const handleExportCsv = () => {
    const suffix = month || 'ca-nam';
    let csv = '';
    let filename = '';

    if (groupBy === 'ledger') {
      if (!ledger) return;
      csv =
        search.trim().length > 0
          ? buildTuitionLedgerCsv(
              { rows: filteredLedgerRows, summary: ledger.summary },
              ledger.periodLabel
            )
          : ledger.csv;
      filename = `so-thu-hoc-phi-${suffix}.csv`;
    } else {
      if (!summary) return;
      csv =
        groupBy === 'class'
          ? buildClassRevenueCsv(filteredClasses)
          : buildTeacherRevenueCsv(filteredTeachers);
      filename =
        groupBy === 'class'
          ? `bao-cao-hoc-phi-theo-lop-${suffix}.csv`
          : `bao-cao-hoc-phi-theo-giao-vien-${suffix}.csv`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất tệp ${filename}`);
  };

  const canExport = groupBy === 'ledger' ? Boolean(ledger) : Boolean(summary);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Filter & Export Controls */}
      <Card className="glass-crystal rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="inline-flex rounded-xl bg-stone-100 dark:bg-stone-900 p-1 border border-stone-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setGroupBy('class')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                groupBy === 'class'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              Theo lớp học
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('teacher')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                groupBy === 'teacher'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              Theo giáo viên
            </button>
            <button
              type="button"
              onClick={() => setGroupBy('ledger')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                groupBy === 'ledger'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-300'
              }`}
            >
              Sổ thu (Kế toán)
            </button>
          </div>

          <input
            id="finance-reports-month"
            name="report_month"
            aria-label="Chọn tháng báo cáo"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3.5 py-2 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-xs font-semibold focus:outline-none"
          />

          {month && (
            <button
              type="button"
              onClick={() => setMonth('')}
              className="text-xs font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
            >
              Xem cả năm
            </button>
          )}

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="finance-reports-search"
              name="report_search"
              type="text"
              placeholder={
                groupBy === 'ledger'
                  ? 'Tìm tên, mã HS, số biên nhận...'
                  : groupBy === 'class'
                    ? 'Tìm lớp hoặc giáo viên...'
                    : 'Tìm giáo viên...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={loading || !canExport}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Xuất Excel (CSV)</span>
        </button>
      </Card>

      {/* Summary KPIs */}
      {groupBy === 'ledger'
        ? ledger && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Tổng thực thu</p>
                <p className="text-xl font-black text-stone-900 dark:text-white mt-1">
                  {ledger.summary.netTotal.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {ledger.summary.count} biên nhận nội bộ
                </p>
              </Card>

              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Tiền mặt</p>
                <p className="text-xl font-black text-amber-600 mt-1">
                  {ledger.summary.cashNet.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {ledger.summary.cashCount} biên nhận
                </p>
              </Card>

              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Chuyển khoản</p>
                <p className="text-xl font-black text-emerald-600 mt-1">
                  {ledger.summary.bankNet.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {ledger.summary.bankCount} biên nhận
                </p>
              </Card>

              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Đã hoàn / Khác</p>
                <p className="text-xl font-black text-rose-600 mt-1">
                  {ledger.summary.refundedTotal.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Hình thức khác: {ledger.summary.otherNet.toLocaleString('vi-VN')} đ
                </p>
              </Card>
            </div>
          )
        : summary && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Tổng phải thu</p>
                <p className="text-xl font-black text-stone-900 dark:text-white mt-1">
                  {summary.totals.totalInvoiced.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {summary.totals.invoiceCount} phiếu báo hiệu lực
                </p>
              </Card>

              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Đã thu</p>
                <p className="text-xl font-black text-emerald-600 mt-1">
                  {summary.totals.totalPaid.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                  Tỷ lệ thu: {summary.totals.collectionRate}%
                </p>
              </Card>

              <Card className="glass-crystal rounded-2xl p-4">
                <p className="text-xs font-semibold text-stone-500">Còn nợ</p>
                <p className="text-xl font-black text-amber-600 mt-1">
                  {summary.totals.totalDebt.toLocaleString('vi-VN')} đ
                </p>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  {summary.totals.unpaidCount} phiếu báo chưa đóng đủ
                </p>
              </Card>
            </div>
          )}

      {/* Report Table */}
      <Card className="glass-crystal rounded-3xl p-5 overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-stone-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
            <span>Đang tổng hợp báo cáo...</span>
          </div>
        ) : groupBy === 'ledger' ? (
          ledgerError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
              Không thể tải sổ thu học phí: {ledgerError}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5 text-sm">
                  <thead>
                    <tr className="text-left text-xs font-bold text-stone-500 uppercase tracking-wider">
                      <th className="px-3 py-3">Ngày thu</th>
                      <th className="px-3 py-3">Số biên nhận</th>
                      <th className="px-3 py-3">Học sinh</th>
                      <th className="px-3 py-3">Mã phiếu báo</th>
                      <th className="px-3 py-3">Kênh thanh toán</th>
                      <th className="px-3 py-3 text-right">Đã thu</th>
                      <th className="px-3 py-3 text-right">Đã hoàn</th>
                      <th className="px-3 py-3 text-right">Thực thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                    {filteredLedgerRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-4 py-10 text-center text-xs sm:text-sm text-stone-500 leading-relaxed max-w-2xl mx-auto"
                        >
                          Chưa có biên nhận thu tiền nào trong kỳ đã chọn. Sổ thu ghi nhận các khoản
                          thanh toán được lập qua &ldquo;Ghi nhận đóng&rdquo; / &ldquo;Ghi nhận
                          khoản thu&rdquo; (tách Tiền mặt / Chuyển khoản); số liệu học phí import cũ
                          được tổng hợp tại tab &ldquo;Theo lớp học&rdquo; và &ldquo;Theo giáo
                          viên&rdquo;.
                        </td>
                      </tr>
                    ) : (
                      filteredLedgerRows.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-stone-50/50 dark:hover:bg-white/5 transition-colors"
                        >
                          <td className="px-3 py-3 text-xs text-stone-500 whitespace-nowrap">
                            {row.paymentDate}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs font-bold whitespace-nowrap">
                            {row.receiptNumber}
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-bold text-stone-900 dark:text-stone-100">
                              {row.studentName}
                            </p>
                            <p className="text-[11px] font-mono text-stone-500">
                              {row.studentCode || '—'}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-xs font-mono text-stone-600 dark:text-stone-300">
                            {row.invoiceNumbers || '—'}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                row.channel === 'cash'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                                  : row.channel === 'bank_transfer'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
                              }`}
                            >
                              {row.channelLabel}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">
                            {row.grossAmount.toLocaleString('vi-VN')} đ
                          </td>
                          <td className="px-3 py-3 text-right text-xs font-semibold text-rose-600 whitespace-nowrap">
                            {row.refundedAmount > 0
                              ? `-${row.refundedAmount.toLocaleString('vi-VN')} đ`
                              : '—'}
                          </td>
                          <td className="px-3 py-3 text-right font-black text-emerald-600 whitespace-nowrap">
                            {row.netAmount.toLocaleString('vi-VN')} đ
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-stone-100 pt-3 text-[11px] text-stone-500 dark:border-white/5 dark:text-stone-400">
                Sổ thu nội bộ phục vụ đối soát kế toán và lập hóa đơn điện tử (HĐĐT) theo quy định.
              </p>
            </div>
          )
        ) : groupBy === 'class' ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5 text-sm">
              <thead>
                <tr className="text-left text-xs font-bold text-stone-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Lớp</th>
                  <th className="px-4 py-3">Giáo viên</th>
                  <th className="px-4 py-3 text-right">Phiếu báo</th>
                  <th className="px-4 py-3 text-right">Phải thu</th>
                  <th className="px-4 py-3 text-right">Đã thu</th>
                  <th className="px-4 py-3 text-right">Còn nợ</th>
                  <th className="px-4 py-3 text-right">Tỷ lệ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-stone-400">
                      Không có dữ liệu phiếu báo học phí cho kỳ đã chọn.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((row) => (
                    <tr
                      key={row.classId}
                      className="hover:bg-stone-50/50 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="px-4 py-3 font-bold text-stone-900 dark:text-stone-100">
                        {row.className}
                      </td>
                      <td className="px-4 py-3 text-stone-600 dark:text-stone-300">
                        {row.teacherName}
                      </td>
                      <td className="px-4 py-3 text-right text-stone-600 dark:text-stone-300">
                        {row.paidCount}/{row.invoiceCount}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {row.totalInvoiced.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {row.totalPaid.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-600">
                        {row.totalDebt.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{row.collectionRate}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5 text-sm">
              <thead>
                <tr className="text-left text-xs font-bold text-stone-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Giáo viên</th>
                  <th className="px-4 py-3 text-right">Số lớp</th>
                  <th className="px-4 py-3 text-right">Phiếu báo</th>
                  <th className="px-4 py-3 text-right">Phải thu</th>
                  <th className="px-4 py-3 text-right">Đã thu</th>
                  <th className="px-4 py-3 text-right">Còn nợ</th>
                  <th className="px-4 py-3 text-right">Tỷ lệ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                {filteredTeachers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-stone-400">
                      Không có dữ liệu phiếu báo học phí cho kỳ đã chọn.
                    </td>
                  </tr>
                ) : (
                  filteredTeachers.map((row) => (
                    <tr
                      key={row.teacherId}
                      className="hover:bg-stone-50/50 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="px-4 py-3 font-bold text-stone-900 dark:text-stone-100">
                        {row.teacherName}
                      </td>
                      <td className="px-4 py-3 text-right text-stone-600 dark:text-stone-300">
                        {row.classCount}
                      </td>
                      <td className="px-4 py-3 text-right text-stone-600 dark:text-stone-300">
                        {row.paidCount}/{row.invoiceCount}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {row.totalInvoiced.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                        {row.totalPaid.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-600">
                        {row.totalDebt.toLocaleString('vi-VN')} đ
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{row.collectionRate}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
