'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useI18n } from '@/contexts/I18nContext';
import Link from 'next/link';
import { Card, CardBody } from '@/components/ui/Card';
import { useProfile } from '@/hooks/useProfile';
import { usePermissions } from '@/hooks/usePermissions';
import { apiFetch, getAttendance } from '@/lib/api/client';
import Badge from '@/components/ui/badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { EmptyState } from '@/components/ui';
import { routes } from '@/lib/routes';
import {
  getAttendanceStatusLabel,
  getAttendanceStatusMeta,
  type AttendanceStatusValue,
} from '@/lib/attendance/statusPresentation';
import PageGuard from '@/components/PageGuard';
import { ResponsiveTable, MobileCard } from '@/components/ui/ResponsiveTable';
import { format } from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import {
  CalendarDaysIcon,
  CheckBadgeIcon,
  XCircleIcon,
  ChartBarIcon,
  FunnelIcon,
  AcademicCapIcon,
  ClipboardDocumentCheckIcon,
  PresentationChartLineIcon,
  InformationCircleIcon,
  PencilSquareIcon,
  ClockIcon,
} from '@heroicons/react/24/outline';

interface AttendanceRecord {
  id: string;
  date: string;
  status: AttendanceStatusValue;
  remarks: string | null;
  className: string;
  subjectName?: string;
}

interface AttendanceStats {
  totalDays: number;
  presentDays: number;
  absentDays: number;
  attendanceRate: number | null;
}

export default function AttendancePageGuarded() {
  return (
    <PageGuard permissions="attendance.view">
      <AttendancePage />
    </PageGuard>
  );
}

function AttendancePage() {
  const { t, locale } = useI18n();
  const { profile, loading: isProfileLoading } = useProfile();
  const { can, isStudent } = usePermissions();
  const canMark = can('attendance.mark');
  const canViewReports = can('attendance.reports');
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [stats, setStats] = useState<AttendanceStats>({
    totalDays: 0,
    presentDays: 0,
    absentDays: 0,
    attendanceRate: null,
  });
  const [recentClasses, setRecentClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    status: 'all',
  });
  const requestIdRef = useRef(0);

  const dateLocale = locale === 'vi' ? vi : enUS;

  const loadAttendanceData = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++requestIdRef.current;
      try {
        const params: any = {};
        if (filters.startDate) params.startDate = filters.startDate;
        if (filters.endDate) params.endDate = filters.endDate;
        if (filters.status && filters.status !== 'all') params.status = filters.status;

        const res = await getAttendance(params, { signal });
        if (signal?.aborted || requestId !== requestIdRef.current) return;
        const recordsData = res.data || [];

        setAttendanceRecords(recordsData);
        setError(null);

        const totalDays = res.summary?.total ?? recordsData.length;
        const presentDays =
          res.summary?.present ??
          recordsData.filter((r: AttendanceRecord) => r.status === 'present').length;
        const absentDays =
          res.summary?.absent ??
          recordsData.filter((r: AttendanceRecord) => r.status === 'absent').length;
        const attendanceRate = totalDays > 0 ? (res.summary?.attendanceRate ?? 0) : null;

        setStats({ totalDays, presentDays, absentDays, attendanceRate });
      } catch (err: unknown) {
        if (signal?.aborted || requestId !== requestIdRef.current) return;
        const errorMessage = err instanceof Error ? err.message : t('common.error');
        console.error('Failed to fetch attendance:', err);
        setError(errorMessage);
        setAttendanceRecords([]);
      } finally {
        if (!signal?.aborted && requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [filters, t]
  );

  const loadTeacherContextData = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++requestIdRef.current;
    try {
      const res = await apiFetch('/api/classes/my-classes', { signal });
      if (res.ok) {
        const data = await res.json();
        if (signal?.aborted || requestId !== requestIdRef.current) return;
        const personal = data.myClasses || [];
        const others = (data.classes || []).filter(
          (c: any) => !personal.some((p: any) => p.id === c.id)
        );
        setRecentClasses([...personal, ...others].slice(0, 6));
      }
    } catch (err) {
      if (signal?.aborted || requestId !== requestIdRef.current) return;
      console.error('Failed to load teacher context:', err);
    } finally {
      if (!signal?.aborted && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!profile) return;

    const controller = new AbortController();
    void (async () => {
      if (isStudent) {
        await loadAttendanceData(controller.signal);
      } else if (canMark || canViewReports) {
        await loadTeacherContextData(controller.signal);
      }
    })();

    return () => controller.abort();
  }, [isStudent, canMark, canViewReports, profile, loadAttendanceData, loadTeacherContextData]);

  if (isProfileLoading || (isStudent && loading)) {
    return (
      <div className="min-h-screen bg-transparent py-4 sm:py-8 px-2.5 sm:px-6 lg:px-10">
        <div className="max-w-[1600px] mx-auto space-y-4 sm:space-y-8">
          <div className="h-28 sm:h-40 w-full bg-stone-100 dark:bg-stone-850 rounded-2xl animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-6">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="h-24 sm:h-32 bg-stone-100 dark:bg-stone-850 rounded-2xl animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // STUDENT VIEW
  if (isStudent) {
    return (
      <div className="min-h-screen bg-transparent py-3 sm:py-6 px-2.5 sm:px-6 lg:px-10">
        <div className="max-w-[1600px] mx-auto space-y-4 sm:space-y-6 relative z-10">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs relative overflow-hidden animate-fade-in">
            <div className="relative z-10 flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400 shrink-0">
                <ClipboardDocumentCheckIcon className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-stone-900 dark:text-white">
                  {t('attendance.dashboard.myAttendance')}
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {t('attendance.dashboard.viewHistory')}
                </p>
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
            >
              <InformationCircleIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="text-sm font-bold">Không thể tải dữ liệu điểm danh</p>
                <p className="mt-1 text-xs">{error}</p>
              </div>
            </div>
          )}

          {/* Stats Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-3.5 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  {t('attendance.dashboard.totalDays')}
                </p>
                <CalendarDaysIcon className="w-4 h-4 text-stone-400" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white tracking-tight">
                {stats.totalDays}
              </p>
            </div>

            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-3.5 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {t('attendance.dashboard.presentDays')}
                </p>
                <CheckBadgeIcon className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                {stats.presentDays}
              </p>
            </div>

            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-3.5 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                  {t('attendance.dashboard.absentDays')}
                </p>
                <XCircleIcon className="w-4 h-4 text-red-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-red-600 dark:text-red-400 tracking-tight">
                {stats.absentDays}
              </p>
            </div>

            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-3.5 sm:p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  {t('attendance.dashboard.attendanceRate')}
                </p>
                <ChartBarIcon className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                {stats.attendanceRate === null ? 'Chưa có dữ liệu' : `${stats.attendanceRate}%`}
              </p>
              <div className="mt-2 h-1 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${stats.attendanceRate ?? 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* History List */}
          <div className="space-y-4 sm:space-y-6">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white tracking-tight flex items-center gap-2">
                <ClockIcon className="w-5 h-5 text-emerald-500" />
                {t('attendance.dashboard.history')}
              </h2>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowFilters(!showFilters)}
                className="px-4 rounded-xl border-stone-200 dark:border-white/10 bg-white/50 dark:bg-stone-800 font-bold uppercase tracking-wider text-xs"
              >
                <FunnelIcon className="w-3.5 h-3.5 mr-1.5" />
                {t('attendance.dashboard.filter')}
              </Button>
            </div>

            {showFilters && (
              <div className="bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200/80 dark:border-white/10 p-4 sm:p-6 shadow-sm animate-fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      Từ ngày
                    </label>
                    <Input
                      type="date"
                      value={filters.startDate}
                      className="rounded-xl border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white text-xs h-9"
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, startDate: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      Đến ngày
                    </label>
                    <Input
                      type="date"
                      value={filters.endDate}
                      className="rounded-xl border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white text-xs h-9"
                      onChange={(e) => setFilters((prev) => ({ ...prev, endDate: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500">
                      {t('common.status')}
                    </label>
                    <Select
                      value={filters.status}
                      className="rounded-xl border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-white text-xs h-9"
                      onChange={(e: any) =>
                        setFilters((prev) => ({ ...prev, status: e.target.value }))
                      }
                    >
                      <option value="all">{t('common.all')}</option>
                      <option value="present">{t('attendance.present')}</option>
                      <option value="absent">{t('attendance.absent')}</option>
                      <option value="late">{t('attendance.late')}</option>
                      <option value="excused">{t('attendance.excused')}</option>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {loading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <div
                    key={i}
                    className="h-24 bg-stone-100 dark:bg-stone-800 rounded-2xl animate-pulse"
                  />
                ))}
              </div>
            ) : attendanceRecords.length === 0 ? (
              <div className="bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border-2 border-dashed border-stone-200 dark:border-white/10 p-12 text-center">
                <EmptyState
                  icon={
                    <CalendarDaysIcon className="w-12 h-12 text-stone-300 dark:text-stone-600 mx-auto mb-4" />
                  }
                  title={t('common.noData')}
                  description={t('attendance.history.noDataDesc')}
                />
              </div>
            ) : (
              <div className="bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200/80 dark:border-white/10 shadow-sm overflow-hidden">
                <ResponsiveTable
                  mobileView={
                    <div className="space-y-2.5 p-3">
                      {attendanceRecords.map((record) => {
                        const statusMeta = getAttendanceStatusMeta(record.status);
                        return (
                          <MobileCard
                            key={record.id}
                            title={record.subjectName || record.className}
                            subtitle={
                              record.date
                                ? format(new Date(record.date), 'EEEE, dd/MM/yyyy', {
                                    locale: dateLocale,
                                  })
                                : '---'
                            }
                            status={{
                              label: getAttendanceStatusLabel(record.status, t),
                              color: statusMeta?.mobileColor || 'gray',
                            }}
                            fields={[
                              { label: t('students.class'), value: record.className },
                              { label: t('common.remarks'), value: record.remarks || '---' },
                            ]}
                            className="rounded-2xl border-stone-200/80 dark:border-white/10 shadow-xs"
                          />
                        );
                      })}
                    </div>
                  }
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="bg-stone-50/90 dark:bg-stone-800/80 border-b border-stone-100 dark:border-white/5">
                          <th className="px-5 py-3 text-left text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {t('common.date')}
                          </th>
                          <th className="px-5 py-3 text-left text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {t('students.class')}
                          </th>
                          <th className="px-5 py-3 text-left text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {t('grades.subject')}
                          </th>
                          <th className="px-5 py-3 text-center text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {t('common.status')}
                          </th>
                          <th className="px-5 py-3 text-left text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {t('common.remarks')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                        {attendanceRecords.map((record) => {
                          const statusMeta = getAttendanceStatusMeta(record.status);
                          return (
                            <tr
                              key={record.id}
                              className="hover:bg-emerald-50/20 dark:hover:bg-emerald-950/20 transition-colors group"
                            >
                              <td className="px-5 py-3.5 text-xs font-bold text-stone-600 dark:text-stone-300">
                                {record.date ? format(new Date(record.date), 'dd/MM/yyyy') : '---'}
                              </td>
                              <td className="px-5 py-3.5 text-xs font-bold text-stone-900 dark:text-white uppercase">
                                {record.className}
                              </td>
                              <td className="px-5 py-3.5 text-xs font-bold text-stone-600 dark:text-stone-300">
                                {record.subjectName || '-'}
                              </td>
                              <td className="px-5 py-3.5 text-center">
                                <Badge
                                  variant={statusMeta?.badgeVariant || 'default'}
                                  className="rounded-full px-3 py-0.5 font-black uppercase tracking-wider text-[9px]"
                                >
                                  {getAttendanceStatusLabel(record.status, t)}
                                </Badge>
                              </td>
                              <td className="px-5 py-3.5 text-xs text-stone-400 italic">
                                {record.remarks || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </ResponsiveTable>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEACHER / ADMIN VIEW
  const sections = [
    {
      title: t('attendance.dashboard.manualMarking'),
      description: t('attendance.dashboard.manualMarkingDesc'),
      href: routes.attendance.mark(),
      icon: PresentationChartLineIcon,
      color: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20',
      show: canMark,
    },
    {
      title: t('attendance.dashboard.reports'),
      description: t('attendance.dashboard.reportsDesc'),
      href: routes.attendance.reports(),
      icon: ChartBarIcon,
      color: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
      show: canViewReports,
    },
    {
      title: t('attendance.dashboard.history'),
      description: t('attendance.history.adminDescription'),
      href: '/dashboard/attendance/history',
      icon: ClockIcon,
      color: 'text-blue-600 bg-blue-500/10 border-blue-500/20',
      show: true,
    },
  ].filter((section) => section.show);

  return (
    <div className="min-h-screen bg-transparent py-4 sm:py-8 px-3 sm:px-6 lg:px-10 pb-28 md:pb-12">
      <div className="max-w-[1600px] mx-auto space-y-6 sm:space-y-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 glass-premium p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-emerald-500/10 shadow-2xl relative overflow-hidden animate-fade-in">
          <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 blur-3xl rounded-full -translate-y-1/2 translate-x-1/2" />
          <div className="relative z-10">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tighter text-stone-900 dark:text-white flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-emerald-500/10 rounded-2xl">
                <AcademicCapIcon className="w-6 h-6 sm:w-8 h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
              {t('attendance.dashboard.title')}
            </h1>
            <p className="mt-3 text-xs sm:text-sm font-medium text-stone-500 dark:text-stone-400 max-w-lg leading-relaxed">
              {t('attendance.dashboard.description')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          {sections.map((section) => (
            <Link key={section.href} href={section.href} className="group">
              <Card className="h-full glass-premium hover-up transition-all border border-stone-200/80 dark:border-white/10 shadow-xl rounded-2xl sm:rounded-3xl overflow-hidden relative">
                <div className="absolute top-0 left-0 w-1.5 h-full bg-stone-100 dark:bg-stone-800 group-hover:bg-emerald-500 transition-colors" />
                <CardBody className="flex flex-col items-center text-center p-6 sm:p-8 relative">
                  <div
                    className={`p-4 sm:p-5 rounded-2xl mb-4 sm:mb-6 transition-all group-hover:scale-110 border ${section.color}`}
                  >
                    <section.icon className="w-8 h-8 sm:w-10 sm:h-10" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-stone-900 dark:text-white mb-2 tracking-tight uppercase">
                    {section.title}
                  </h3>
                  <p className="text-stone-500 dark:text-stone-400 text-xs sm:text-sm font-medium leading-relaxed">
                    {section.description}
                  </p>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>

        {/* Teacher Recent Activity */}
        {canMark && recentClasses.length > 0 && (
          <div className="space-y-4 sm:space-y-6">
            <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white tracking-tight flex items-center gap-2.5 px-1">
              <ClipboardDocumentCheckIcon className="w-5 h-5 text-emerald-500" />
              {t('attendance.dashboard.myClasses')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {recentClasses.map((cls) => (
                <div
                  key={cls.id}
                  className="glass-premium p-4 sm:p-5 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-sm flex items-center justify-between hover-up transition-all group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 bg-stone-100 dark:bg-stone-800 rounded-xl flex items-center justify-center font-black text-stone-500 dark:text-stone-400 group-hover:bg-emerald-500 group-hover:text-white transition-all uppercase tracking-tight text-xs shrink-0">
                      {cls.name.substring(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-black text-stone-900 dark:text-white tracking-tight uppercase text-xs truncate">
                        {cls.name}
                      </p>
                      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest truncate">
                        {cls.subject_name || 'Instruction'}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/dashboard/attendance/mark?classId=${cls.id}`}
                    className="p-2.5 bg-stone-50 dark:bg-stone-800 text-stone-500 dark:text-stone-300 rounded-xl hover:bg-emerald-600 hover:text-white dark:hover:bg-emerald-600 dark:hover:text-white transition-all shadow-xs shrink-0"
                    title="Điểm danh lớp này"
                  >
                    <PencilSquareIcon className="w-4 h-4" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Efficiency Tips */}
        <div className="glass-premium bg-stone-900 rounded-[40px] border-none shadow-2xl overflow-hidden relative group">
          <div className="absolute top-0 right-0 p-12 opacity-10 blur-sm group-hover:opacity-20 transition-opacity">
            <ClipboardDocumentCheckIcon className="w-48 h-48 text-white" />
          </div>
          <CardBody className="flex flex-col md:flex-row items-center md:items-start gap-8 p-12 relative z-10 text-white">
            <div className="p-5 bg-white/10 rounded-[28px] backdrop-blur-xl border border-white/10 shrink-0">
              <InformationCircleIcon className="w-10 h-10 text-emerald-400" />
            </div>
            <div className="space-y-6">
              <h3 className="text-2xl font-black tracking-tight uppercase italic text-emerald-400">
                {t('attendance.dashboard.tipTitle')}
              </h3>
              <ul className="space-y-4">
                <li className="flex items-center gap-4 text-stone-300 font-medium">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
                  <span dangerouslySetInnerHTML={{ __html: t('attendance.dashboard.tip1') }} />
                </li>
                <li className="flex items-center gap-4 text-stone-300 font-medium">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
                  <span dangerouslySetInnerHTML={{ __html: t('attendance.dashboard.tip2') }} />
                </li>
              </ul>
            </div>
          </CardBody>
        </div>
      </div>
    </div>
  );
}
