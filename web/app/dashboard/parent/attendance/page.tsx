'use client';

import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFetch } from '@/hooks/useFetch';
import ChildSwitcher from '@/components/dashboard/widgets/ChildSwitcher';
import { StatCard } from '@/components/ui/Card';
import { SkeletonStatCard } from '@/components/ui/skeleton';
import Badge from '@/components/ui/badge';
import Empty from '@/components/ui/empty';
import { Card } from '@/components/ui';
import Link from 'next/link';
import {
  Loader2,
  CheckCircle,
  Clock,
  AlertCircle,
  FileText,
  AlertTriangle,
  CalendarCheck,
} from 'lucide-react';
import EmptyState from '@/components/EmptyState';
import { calculateConductFromCounts } from '@/lib/attendance/rate';
import { getApprovedParentLinks } from '@/lib/parents/links';

export default function ParentAttendancePage() {
  // Fetch approved linked children
  const { data: linksData, loading: linksLoading } = useFetch<any>('/api/parent/links');

  const links = getApprovedParentLinks(linksData);

  const searchParams = useSearchParams();
  const requestedChildId = searchParams.get('child_id') || '';
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const preferredChildId =
    selectedChildId ||
    (requestedChildId && links.some((l) => l.student_id === requestedChildId)
      ? requestedChildId
      : '');
  const activeChildId = preferredChildId || links[0]?.student_id || '';

  // Fetch full attendance history
  const { data: attendanceData, loading: attendanceLoading } = useFetch<any>(
    activeChildId ? `/api/attendance?student_id=${activeChildId}&limit=100` : null
  );

  const activeChild = links.find((l) => l.student_id === activeChildId)?.student;
  const rawAttendance = useMemo(() => attendanceData?.data || [], [attendanceData]);

  const classOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of rawAttendance) {
      const id = a.class_id || a.class?.id;
      const name = a.class?.name || id;
      if (id && name) map.set(id, name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [rawAttendance]);

  const attendance = useMemo(() => {
    if (selectedClassFilter === 'all') return rawAttendance;
    return rawAttendance.filter((a: any) => (a.class_id || a.class?.id) === selectedClassFilter);
  }, [rawAttendance, selectedClassFilter]);

  // Calculate detailed counts from attendance history
  const attendanceStats = useMemo(() => {
    const total = attendance.length;
    const present = attendance.filter((a: any) => a.status === 'present').length;
    const late = attendance.filter((a: any) => a.status === 'late').length;
    const absent = attendance.filter((a: any) => a.status === 'absent').length;
    const excused = attendance.filter((a: any) => a.status === 'excused').length;
    return { total, present, late, absent, excused };
  }, [attendance]);

  const conduct = useMemo(() => calculateConductFromCounts(attendanceStats), [attendanceStats]);

  if (linksLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }

  if (links.length === 0) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto min-h-[60vh] flex flex-col items-center justify-center">
        <EmptyState
          title="Chưa có học sinh liên kết"
          description="Tài khoản phụ huynh của bạn hiện chưa được kết nối với học sinh nào. Vui lòng kết nối để bắt đầu theo dõi học tập của con."
          action={{
            label: 'Kết nối học sinh ngay',
            href: '/dashboard/parent/link-student',
          }}
        />
      </div>
    );
  }

  const childrenList = links.map((l) => ({
    id: l.student_id,
    full_name: l.student?.full_name || '',
    student_code: l.student?.student_code || '',
  }));

  return (
    <main className="p-4 sm:p-8 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200/50 dark:border-white/5">
        <div>
          <h1 className="text-3xl font-black text-stone-900 dark:text-white uppercase tracking-tight flex items-center gap-3">
            <CheckCircle className="w-8 h-8 text-amber-500" />
            Chuyên cần của con
          </h1>
          <p className="text-stone-500 dark:text-stone-400 text-sm mt-1">
            Theo dõi điểm chuyên cần, nghỉ học và đi muộn hàng ngày của các con
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeChildId && (
            <Link
              href={`/dashboard/students/${activeChildId}/monthly-report`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-stone-200 dark:border-white/10 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-amber-500"
            >
              <FileText className="w-4 h-4" />
              Phiếu báo tháng
            </Link>
          )}
          <Link
            href="/dashboard/requests"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            Xin nghỉ phép cho con
          </Link>
        </div>
      </div>

      {/* Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <ChildSwitcher
          childrenList={childrenList}
          selectedChildId={activeChildId}
          onSelectChild={(id) => {
            setSelectedChildId(id);
            setSelectedClassFilter('all');
          }}
        />
        {classOptions.length > 1 && (
          <select
            aria-label="Lọc theo lớp học"
            value={selectedClassFilter}
            onChange={(e) => setSelectedClassFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-stone-900 text-xs font-bold"
          >
            <option value="all">Tất cả lớp của con</option>
            {classOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeChildId &&
        !attendanceLoading &&
        (attendanceStats.absent > 0 || (conduct.score !== null && conduct.score < 6.5)) && (
          <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <div className="space-y-0.5">
              <p className="font-bold">Lưu ý chuyên cần của {activeChild?.full_name}</p>
              <p>
                Hiện ghi nhận <strong>{attendanceStats.absent} buổi vắng không phép</strong>
                {conduct.score !== null
                  ? ` (điểm chuyên cần ${conduct.score}/10 — ${conduct.labelVi})`
                  : ''}
                . Nếu con nghỉ có lý do, phụ huynh vui lòng gửi đơn xin nghỉ phép để trung tâm cập
                nhật sang Có phép.
              </p>
            </div>
          </div>
        )}

      {activeChildId && (
        <>
          {/* Summary Stats */}
          {attendanceLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <SkeletonStatCard />
              <SkeletonStatCard />
              <SkeletonStatCard />
              <SkeletonStatCard />
              <SkeletonStatCard />
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard
                label="Điểm chuyên cần"
                value={conduct.score === null ? '—' : `${conduct.score}/10`}
                color={
                  conduct.score === null
                    ? 'slate'
                    : conduct.score >= 8
                      ? 'emerald'
                      : conduct.score >= 6.5
                        ? 'orange'
                        : 'slate'
                }
                icon={<CheckCircle className="w-5 h-5" />}
                subtitle={
                  conduct.rate === null
                    ? 'Chưa có dữ liệu điểm danh'
                    : `${conduct.rate}% • ${conduct.labelVi}`
                }
              />
              <StatCard
                label="Có mặt"
                value={attendanceStats.present}
                color="emerald"
                icon={<CheckCircle className="w-5 h-5 text-emerald-500" />}
                subtitle="Đúng giờ (100%)"
              />
              <StatCard
                label="Đi muộn"
                value={attendanceStats.late}
                color="orange"
                icon={<Clock className="w-5 h-5 text-amber-500" />}
                subtitle="Tính 75%"
              />
              <StatCard
                label="Có phép"
                value={attendanceStats.excused}
                color="slate"
                icon={<CalendarCheck className="w-5 h-5 text-sky-500" />}
                subtitle="Tính 50%"
              />
              <StatCard
                label="Vắng không phép"
                value={attendanceStats.absent}
                color="slate"
                icon={<AlertCircle className="w-5 h-5 text-rose-500" />}
                subtitle="Tính 0%"
              />
            </div>
          )}

          {/* Detailed Logs */}
          <div className="space-y-6 pt-4">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-lg font-black uppercase tracking-widest text-stone-850 dark:text-white flex items-center gap-3">
                <div className="w-1.5 h-6 bg-amber-500 rounded-full" />
                Lịch sử chuyên cần: {activeChild?.full_name}
              </h2>
              {attendanceLoading && <Loader2 className="w-5 h-5 text-amber-500 animate-spin" />}
            </div>

            {attendanceLoading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
              </div>
            ) : attendance.length === 0 ? (
              <Card className="overflow-hidden border-stone-200 dark:border-white/5 bg-white dark:bg-stone-900/50 shadow-xl p-12 text-center">
                <Empty
                  title="Không có dữ liệu điểm danh"
                  description="Chưa tìm thấy bản ghi chuyên cần nào cho học sinh này."
                />
              </Card>
            ) : (
              <Card
                padding="none"
                className="overflow-hidden border-stone-200 dark:border-white/5 bg-white dark:bg-stone-900/50 shadow-xl"
              >
                <div className="p-2">
                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3 p-2">
                    {attendance.map((a: any) => (
                      <div
                        key={a.id}
                        className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-white/5 shadow-sm space-y-3"
                      >
                        <div className="flex justify-between items-start">
                          <div className="font-serif italic font-black text-stone-900 dark:text-white capitalize text-sm">
                            {new Date(a.date).toLocaleDateString('vi-VN', {
                              weekday: 'long',
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </div>
                          <Badge
                            variant={
                              a.status === 'present'
                                ? 'success'
                                : a.status === 'absent'
                                  ? 'danger'
                                  : 'warning'
                            }
                            className="font-black text-[9px] uppercase tracking-widest px-3"
                          >
                            {a.status === 'present'
                              ? 'Có mặt'
                              : a.status === 'absent'
                                ? 'Vắng mặt'
                                : a.status === 'late'
                                  ? 'Đi muộn'
                                  : 'Có phép'}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-stone-400">
                          <span>Lớp học</span>
                          <span className="text-stone-700 dark:text-stone-300">
                            {a.class?.name ?? a.class_id}
                          </span>
                        </div>
                        {(a.notes || a.remarks) && (
                          <div className="pt-2 border-t border-stone-50 dark:border-white/5">
                            <p className="text-[10px] text-stone-500 leading-relaxed italic">
                              &quot;{a.notes ?? a.remarks}&quot;
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto rounded-2xl border border-stone-100 dark:border-white/5 shadow-inner m-4">
                    <table className="min-w-full text-sm font-sans">
                      <thead className="bg-stone-50/50 dark:bg-white/[0.02]">
                        <tr>
                          <th className="text-left px-6 py-4 font-black text-stone-400 uppercase tracking-widest text-[10px]">
                            Thời gian
                          </th>
                          <th className="text-left px-6 py-4 font-black text-stone-400 uppercase tracking-widest text-[10px]">
                            Lớp học
                          </th>
                          <th className="text-left px-6 py-4 font-black text-stone-400 uppercase tracking-widest text-[10px]">
                            Trạng thái
                          </th>
                          <th className="text-left px-6 py-4 font-black text-stone-400 uppercase tracking-widest text-[10px]">
                            Ghi chú
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-50 dark:divide-white/5">
                        {attendance.map((a: any) => (
                          <tr
                            key={a.id}
                            className="hover:bg-amber-500/[0.02] transition-colors group"
                          >
                            <td className="px-6 py-4">
                              <div className="flex flex-col">
                                <span className="font-serif italic font-black text-stone-900 dark:text-white capitalize">
                                  {new Date(a.date).toLocaleDateString('vi-VN', {
                                    weekday: 'long',
                                  })}
                                </span>
                                <span className="text-[10px] font-black text-stone-400 uppercase tracking-widest">
                                  {new Date(a.date).toLocaleDateString('vi-VN')}
                                </span>
                              </div>
                            </td>
                            <td className="px-6 py-4 font-bold text-stone-600 dark:text-stone-300">
                              {a.class?.name ?? a.class_id}
                            </td>
                            <td className="px-6 py-4">
                              <Badge
                                variant={
                                  a.status === 'present'
                                    ? 'success'
                                    : a.status === 'absent'
                                      ? 'danger'
                                      : 'warning'
                                }
                                className="font-black text-[9px] uppercase tracking-widest px-3"
                              >
                                {a.status === 'present'
                                  ? 'Có mặt'
                                  : a.status === 'absent'
                                    ? 'Vắng mặt'
                                    : a.status === 'late'
                                      ? 'Đi muộn'
                                      : 'Có phép'}
                              </Badge>
                            </td>
                            <td className="px-6 py-4 text-stone-500 italic text-xs group-hover:text-stone-900 dark:group-hover:text-stone-300 transition-colors">
                              {a.notes ?? a.remarks ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </>
      )}
    </main>
  );
}
