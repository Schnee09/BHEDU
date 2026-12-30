'use client';

import { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Printer,
  Copy,
  CalendarCheck,
  Award,
  CreditCard,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useFetch } from '@/hooks/useFetch';
import {
  buildMonthlySlipZaloText,
  type MonthlySlipSummary,
} from '@/lib/reports/monthlyProgressSlip';

interface MonthlySlipPayload {
  student: {
    id: string;
    full_name: string;
    student_code: string | null;
    grade_level: string | null;
  };
  month: string;
  classes: Array<{ id: string; name: string }>;
  attendance: Array<{
    id: string;
    date: string;
    status: string;
    remarks: string | null;
    className: string | null;
  }>;
  grades: Array<{
    id: string;
    score: number | null;
    componentType: string | null;
    gradedAt: string | null;
    subjectName: string | null;
    className: string | null;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: number;
    paidAmount: number;
    dueDate: string;
    className: string | null;
  }> | null;
  canViewFinance: boolean;
  summary: MonthlySlipSummary;
}

function getDefaultMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function StudentMonthlyReportPage() {
  const params = useParams<{ id: string }>();
  const studentId = params?.id || '';
  const [month, setMonth] = useState<string>(getDefaultMonth);

  const url = useMemo(
    () => (studentId ? `/api/students/${studentId}/monthly-slip?month=${month}` : ''),
    [studentId, month]
  );

  const {
    data: res,
    loading,
    error,
  } = useFetch<{ success: boolean; data: MonthlySlipPayload }>(url);
  const slip = res?.data;

  const [yearPart, monthPart] = month.split('-');
  const monthLabel = yearPart && monthPart ? `${monthPart}/${yearPart}` : month;

  const handleCopyZalo = async () => {
    if (!slip) return;
    const text = buildMonthlySlipZaloText({
      studentName: slip.student.full_name,
      studentCode: slip.student.student_code,
      month: slip.month,
      classNames: slip.classes.map((c) => c.name),
      summary: slip.summary,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Đã sao chép nội dung Phiếu liên lạc để gửi Zalo!');
    } catch {
      toast.error('Không thể sao chép vào bộ nhớ tạm');
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-3 py-4 sm:px-6 sm:py-8 space-y-5 pb-24 print:p-0 print:max-w-none">
      {/* Controls bar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/dashboard/students/${studentId}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 dark:text-stone-300 hover:text-amber-600"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại hồ sơ học sinh</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Chọn tháng phiếu liên lạc"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-bold"
          />
          <button
            type="button"
            onClick={handleCopyZalo}
            disabled={!slip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Sao chép Zalo</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!slip}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>In phiếu</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-16 flex flex-col items-center gap-3 text-stone-500">
          <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
          <p className="text-xs font-semibold">
            Đang tổng hợp phiếu liên lạc tháng {monthLabel}...
          </p>
        </div>
      ) : error || !slip ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 dark:bg-rose-950/20 dark:border-rose-900 p-5 flex items-center gap-3 text-rose-700 dark:text-rose-300 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>Không thể tải phiếu liên lạc. Vui lòng kiểm tra quyền truy cập hoặc thử lại.</span>
        </div>
      ) : (
        <article className="rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#181613] p-5 sm:p-8 shadow-sm space-y-6 print:border-stone-400 print:shadow-none print:rounded-none">
          {/* Formal Slip Header */}
          <div className="border-b border-dashed border-stone-300 dark:border-stone-700 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-[11px] font-black uppercase tracking-widest text-amber-600">
                Trung tâm Giáo dục Bùi Hoàng
              </p>
              <h1 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-white mt-0.5">
                PHIẾU LIÊN LẠC THÁNG {monthLabel}
              </h1>
            </div>
            <div className="text-xs sm:text-right space-y-0.5">
              <p className="font-extrabold text-stone-900 dark:text-white text-sm">
                {slip.student.full_name}
              </p>
              {slip.student.student_code && (
                <p className="font-mono text-stone-500">Mã HS: {slip.student.student_code}</p>
              )}
              {slip.classes.length > 0 && (
                <p className="text-stone-600 dark:text-stone-300">
                  Lớp: <strong>{slip.classes.map((c) => c.name).join(', ')}</strong>
                </p>
              )}
            </div>
          </div>

          {/* 1. Attendance Summary */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-white">
              <CalendarCheck className="w-4 h-4 text-emerald-600" />
              <h2>1. Chuyên cần tháng {monthLabel}</h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center">
              <div className="rounded-2xl bg-stone-50 dark:bg-stone-900 p-3 border border-stone-200/70 dark:border-stone-800">
                <p className="text-[10px] font-bold uppercase text-stone-500">Tổng buổi</p>
                <p className="text-lg font-black text-stone-900 dark:text-white">
                  {slip.summary.attendance.total}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-200/70 dark:border-emerald-900">
                <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  Có mặt
                </p>
                <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                  {slip.summary.attendance.present}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 p-3 border border-amber-200/70 dark:border-amber-900">
                <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                  Đi muộn
                </p>
                <p className="text-lg font-black text-amber-700 dark:text-amber-300">
                  {slip.summary.attendance.late}
                </p>
              </div>
              <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/30 p-3 border border-sky-200/70 dark:border-sky-900">
                <p className="text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                  Có phép
                </p>
                <p className="text-lg font-black text-sky-700 dark:text-sky-300">
                  {slip.summary.attendance.excused}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/30 p-3 border border-rose-200/70 dark:border-rose-900">
                <p className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">
                  Vắng
                </p>
                <p className="text-lg font-black text-rose-700 dark:text-rose-300">
                  {slip.summary.attendance.absent}
                </p>
              </div>
              <div className="rounded-2xl bg-blue-50 dark:bg-blue-950/30 p-3 border border-blue-200/70 dark:border-blue-900">
                <p className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">
                  Điểm chuyên cần
                </p>
                <p className="text-lg font-black text-blue-700 dark:text-blue-300">
                  {slip.summary.attendance.score !== null
                    ? `${slip.summary.attendance.score}/10`
                    : '—'}
                </p>
                <p className="text-[10px] font-semibold text-blue-600/80 dark:text-blue-300/80">
                  {slip.summary.attendance.rate !== null
                    ? `${slip.summary.attendance.rate}% • ${slip.summary.attendance.standingLabel}`
                    : 'Chưa có dữ liệu'}
                </p>
              </div>
            </div>
          </section>

          {/* 2. Grades in month */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-white">
                <Award className="w-4 h-4 text-amber-500" />
                <h2>2. Kết quả học tập trong tháng</h2>
              </div>
              {slip.summary.grades.average !== null && (
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  TB: {slip.summary.grades.average}
                </span>
              )}
            </div>

            {slip.grades.length === 0 ? (
              <p className="text-xs text-stone-500 italic">
                Chưa có đầu điểm kiểm tra nào được ghi nhận trong tháng {monthLabel}.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-stone-800">
                <table className="min-w-full text-xs divide-y divide-stone-100 dark:divide-stone-800">
                  <thead className="bg-stone-50 dark:bg-stone-900/60 text-stone-500 uppercase font-bold">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left">Lớp / Môn</th>
                      <th className="px-3.5 py-2.5 text-left">Loại điểm</th>
                      <th className="px-3.5 py-2.5 text-right">Điểm số</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {slip.grades.map((g) => (
                      <tr key={g.id}>
                        <td className="px-3.5 py-2.5 font-semibold text-stone-800 dark:text-stone-200">
                          {g.className || g.subjectName || '—'}
                        </td>
                        <td className="px-3.5 py-2.5 text-stone-500">
                          {g.componentType || 'Kiểm tra'}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-black text-amber-600">
                          {g.score ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 3. Finance in month (only when permitted) */}
          {slip.canViewFinance && slip.summary.finance && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900 dark:text-white">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <h2>3. Tình hình học phí tháng {monthLabel}</h2>
                </div>
                <Link
                  href={`/dashboard/parent/finance?child_id=${slip.student.id}`}
                  className="text-xs font-bold text-amber-600 hover:underline print:hidden"
                >
                  Xem chi tiết & VietQR →
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl bg-stone-50 dark:bg-stone-900 p-3.5 border border-stone-200/70 dark:border-stone-800">
                  <p className="text-[10px] font-bold uppercase text-stone-500">Tổng học phí</p>
                  <p className="text-base font-black text-stone-900 dark:text-white">
                    {slip.summary.finance.totalInvoiced.toLocaleString('vi-VN')} đ
                  </p>
                </div>
                <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 p-3.5 border border-emerald-200/70 dark:border-emerald-900">
                  <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    Đã đóng
                  </p>
                  <p className="text-base font-black text-emerald-700 dark:text-emerald-300">
                    {slip.summary.finance.totalPaid.toLocaleString('vi-VN')} đ
                  </p>
                </div>
                <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 p-3.5 border border-amber-200/70 dark:border-amber-900">
                  <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                    Còn cần đóng
                  </p>
                  <p className="text-base font-black text-amber-700 dark:text-amber-300">
                    {slip.summary.finance.totalDebt.toLocaleString('vi-VN')} đ
                  </p>
                </div>
              </div>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
