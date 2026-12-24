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

interface FinanceReportsTabProps {
  academicYearId: string;
}

export default function FinanceReportsTab({ academicYearId }: FinanceReportsTabProps) {
  const [month, setMonth] = useState('');
  const [groupBy, setGroupBy] = useState<'class' | 'teacher'>('class');
  const [search, setSearch] = useState('');

  const queryUrl = useMemo(() => {
    if (!academicYearId) return '';
    const params = new URLSearchParams({ academic_year_id: academicYearId });
    if (month) params.set('month', month);
    return `/api/admin/finance/class-summary?${params.toString()}`;
  }, [academicYearId, month]);

  const { data: res, loading } = useFetch<{
    success: boolean;
    data: ClassRevenueSummary & { month: string | null };
  }>(queryUrl);

  const summary = res?.data;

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

  const handleExportCsv = () => {
    if (!summary) return;
    const csv =
      groupBy === 'class'
        ? buildClassRevenueCsv(filteredClasses)
        : buildTeacherRevenueCsv(filteredTeachers);
    const suffix = month || 'ca-nam';
    const filename =
      groupBy === 'class'
        ? `bao-cao-hoc-phi-theo-lop-${suffix}.csv`
        : `bao-cao-hoc-phi-theo-giao-vien-${suffix}.csv`;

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
          </div>

          <input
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
              type="text"
              placeholder={groupBy === 'class' ? 'Tìm lớp hoặc giáo viên...' : 'Tìm giáo viên...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-white/10 rounded-xl text-xs focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={loading || !summary}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Xuất Excel (CSV)</span>
        </button>
      </Card>

      {/* Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="glass-crystal rounded-2xl p-4">
            <p className="text-xs font-semibold text-stone-500">Tổng phải thu</p>
            <p className="text-xl font-black text-stone-900 dark:text-white mt-1">
              {summary.totals.totalInvoiced.toLocaleString('vi-VN')} đ
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {summary.totals.invoiceCount} hóa đơn hiệu lực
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
              {summary.totals.unpaidCount} hóa đơn chưa đóng đủ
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
        ) : groupBy === 'class' ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-150 dark:divide-white/5 text-sm">
              <thead>
                <tr className="text-left text-xs font-bold text-stone-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Lớp</th>
                  <th className="px-4 py-3">Giáo viên</th>
                  <th className="px-4 py-3 text-right">Hóa đơn</th>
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
                      Không có dữ liệu hóa đơn cho kỳ đã chọn.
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
                  <th className="px-4 py-3 text-right">Hóa đơn</th>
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
                      Không có dữ liệu hóa đơn cho kỳ đã chọn.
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
