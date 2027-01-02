'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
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
import { calculateConductFromCounts } from '@/lib/attendance/rate';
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
  PhoneIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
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
  lateDays: number;
  excusedDays: number;
  absentDays: number;
  attendanceRate: number | null;
  conductScore: number | null;
  conductLabel: string;
  conductColor: 'emerald' | 'blue' | 'amber' | 'rose' | 'stone';
}

interface TodayClassOverview {
  id: string;
  name: string;
  scheduled_today: boolean;
  start_time: string | null;
  end_time: string | null;
  room: string | null;
  enrolled_count: number;
  marked_count: number;
  is_marked: boolean;
  present_count: number;
  late_count: number;
  excused_count: number;
  absent_count: number;
}

interface AbsentTodayItem {
  id: string;
  class_id: string;
  class_name: string;
  student_id: string;
  student_name: string;
  student_code: string | null;
  status: 'absent' | 'late';
  remarks: string | null;
  parent_name: string | null;
  parent_phone: string | null;
}

interface TodayOverviewData {
  date: string;
  is_management: boolean;
  classes: TodayClassOverview[];
  scheduled_today_count: number;
  marked_today_count: number;
  unmarked_today_count: number;
  absent_today: AbsentTodayItem[];
}

export default function AttendancePageGuarded() {
  return (
    <PageGuard permissions="attendance.view">
      <AttendancePage />
    </PageGuard>
  );
}

function getStandingBadgeClasses(color: AttendanceStats['conductColor']) {
  switch (color) {
    case 'emerald':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'blue':
      return 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300';
    case 'amber':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
    case 'rose':
      return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300';
  }
}

function AttendancePage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { profile, loading: isProfileLoading } = useProfile();
  const { can, isStudent } = usePermissions();
  const canMark = can('attendance.mark');
  const canViewReports = can('attendance.reports');
  const isParent = profile?.role === 'parent';
  const isTutor = profile?.role === 'tutor';

  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [stats, setStats] = useState<AttendanceStats>({
    totalDays: 0,
    presentDays: 0,
    lateDays: 0,
    excusedDays: 0,
    absentDays: 0,
    attendanceRate: null,
    conductScore: null,
    conductLabel: 'Chưa có dữ liệu',
    conductColor: 'stone',
  });
  const [todayOverview, setTodayOverview] = useState<TodayOverviewData | null>(null);
  const [showAllTodayClasses, setShowAllTodayClasses] = useState(false);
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

  useEffect(() => {
    if (isParent) {
      router.replace('/dashboard/parent/attendance');
    }
  }, [isParent, router]);

  const loadAttendanceData = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++requestIdRef.current;
      try {
        const params: Record<string, string> = {};
        if (filters.startDate) params.startDate = filters.startDate;
        if (filters.endDate) params.endDate = filters.endDate;
        if (filters.status && filters.status !== 'all') params.status = filters.status;

        const res = await getAttendance(params, { signal });
        if (signal?.aborted || requestId !== requestIdRef.current) return;
        const recordsData = (res.data || []) as any[];
        const normalized: AttendanceRecord[] = recordsData.map((r) => ({
          id: r.id,
          date: r.date,
          status: r.status,
          remarks: r.remarks ?? r.notes ?? null,
          className: r.className ?? r.class?.name ?? 'Lớp học',
          subjectName: r.subjectName ?? r.subject?.name,
        }));

        setAttendanceRecords(normalized);
        setError(null);

        const presentDays =
          res.summary?.present ?? normalized.filter((r) => r.status === 'present').length;
        const lateDays = res.summary?.late ?? normalized.filter((r) => r.status === 'late').length;
        const excusedDays =
          res.summary?.excused ?? normalized.filter((r) => r.status === 'excused').length;
        const absentDays =
          res.summary?.absent ?? normalized.filter((r) => r.status === 'absent').length;
        const totalDays = presentDays + lateDays + excusedDays + absentDays;
        const conduct = calculateConductFromCounts({
          present: presentDays,
          late: lateDays,
          excused: excusedDays,
          absent: absentDays,
        });

        setStats({
          totalDays,
          presentDays,
          lateDays,
          excusedDays,
          absentDays,
          attendanceRate: conduct.rate,
          conductScore: conduct.score,
          conductLabel: conduct.labelVi,
          conductColor: conduct.color,
        });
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

  const loadOperationalOverview = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++requestIdRef.current;
    try {
      const res = await apiFetch('/api/attendance/today-overview', { signal });
      if (res.ok) {
        const json = await res.json();
        if (signal?.aborted || requestId !== requestIdRef.current) return;
        if (json?.data) {
          setTodayOverview(json.data as TodayOverviewData);
        }
      }
    } catch (err) {
      if (signal?.aborted || requestId !== requestIdRef.current) return;
      console.error('Failed to load today attendance overview:', err);
    } finally {
      if (!signal?.aborted && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!profile || isParent || isTutor) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    void (async () => {
      if (isStudent) {
        await loadAttendanceData(controller.signal);
      } else if (canMark || canViewReports) {
        await loadOperationalOverview(controller.signal);
      } else {
        setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [
    isStudent,
    isParent,
    isTutor,
    canMark,
    canViewReports,
    profile,
    loadAttendanceData,
    loadOperationalOverview,
  ]);

  const classBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { className: string; present: number; late: number; excused: number; absent: number }
    >();
    for (const r of attendanceRecords) {
      const cur = map.get(r.className) || {
        className: r.className,
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
      };
      if (r.status === 'present') cur.present += 1;
      else if (r.status === 'late') cur.late += 1;
      else if (r.status === 'excused') cur.excused += 1;
      else if (r.status === 'absent') cur.absent += 1;
      map.set(r.className, cur);
    }
    return Array.from(map.values()).map((c) => {
      const total = c.present + c.late + c.excused + c.absent;
      return { ...c, total, conduct: calculateConductFromCounts(c) };
    });
  }, [attendanceRecords]);

  if (isProfileLoading || isParent || (isStudent && loading)) {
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

  // TUTOR VIEW
  if (isTutor) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <Card className="max-w-lg w-full rounded-3xl border border-stone-200 dark:border-white/10 p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
            <AcademicCapIcon className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black text-stone-900 dark:text-white">
            Điểm danh buổi học kèm
          </h1>
          <p className="text-sm text-stone-500 dark:text-stone-400">
            Với vai trò Gia sư, việc ghi nhận học sinh có mặt, vắng hay dời lịch được thực hiện trực
            tiếp trong mục <strong>Học kèm</strong> để đồng bộ nhận xét từng buổi.
          </p>
          <div className="pt-2">
            <Link href="/dashboard/tutoring">
              <Button className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold px-6">
                Mở mục Học kèm
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  // STUDENT VIEW
  if (isStudent) {
    return (
      <div className="min-h-screen bg-transparent py-3 sm:py-6 px-2.5 sm:px-6 lg:px-10">
        <div className="max-w-[1600px] mx-auto space-y-4 sm:space-y-6 relative z-10">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-6 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400 shrink-0">
                <ClipboardDocumentCheckIcon className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-stone-900 dark:text-white">
                  Chuyên cần của tôi
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Theo dõi điểm chuyên cần, tỷ lệ tham gia và lịch sử điểm danh từng môn
                </p>
              </div>
            </div>
            <Link href="/dashboard/requests">
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl font-bold text-xs gap-1.5 w-full sm:w-auto justify-center"
              >
                <DocumentTextIcon className="w-4 h-4" />
                Gửi đơn xin nghỉ phép
              </Button>
            </Link>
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

          {/* Conduct Score Hero + 4 Status Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-black uppercase tracking-wider text-stone-500">
                  Điểm chuyên cần
                </p>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getStandingBadgeClasses(stats.conductColor)}`}
                >
                  {stats.conductLabel}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-stone-900 dark:text-white tracking-tight">
                  {stats.conductScore !== null ? stats.conductScore.toFixed(1) : '—'}
                </span>
                <span className="text-sm font-bold text-stone-400">/ 10</span>
                {stats.attendanceRate !== null && (
                  <span className="ml-auto text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                    {stats.attendanceRate}%
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="h-2 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${stats.attendanceRate ?? 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-stone-400">
                  Tính trên {stats.totalDays} buổi (Có mặt 100%, Đi muộn 75%, Có phép 50%, Vắng 0%)
                </p>
              </div>
            </div>

            <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Có mặt
                  </p>
                  <CheckBadgeIcon className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {stats.presentDays}
                </p>
                <p className="text-[10px] text-stone-400 mt-1">Đúng giờ</p>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Đi muộn
                  </p>
                  <ClockIcon className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-3xl font-black text-amber-600 dark:text-amber-400">
                  {stats.lateDays}
                </p>
                <p className="text-[10px] text-stone-400 mt-1">Tính 75%</p>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    Có phép
                  </p>
                  <CalendarDaysIcon className="w-4 h-4 text-sky-500" />
                </div>
                <p className="text-3xl font-black text-sky-600 dark:text-sky-400">
                  {stats.excusedDays}
                </p>
                <p className="text-[10px] text-stone-400 mt-1">Tính 50%</p>
              </div>

              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Vắng
                  </p>
                  <XCircleIcon className="w-4 h-4 text-rose-500" />
                </div>
                <p className="text-3xl font-black text-rose-600 dark:text-rose-400">
                  {stats.absentDays}
                </p>
                <p className="text-[10px] text-stone-400 mt-1">Không phép</p>
              </div>
            </div>
          </div>

          {/* Per-class breakdown */}
          {classBreakdown.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {classBreakdown.map((cls) => (
                <div
                  key={cls.className}
                  className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-black text-stone-900 dark:text-white truncate">
                      {cls.className}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {cls.present} có mặt • {cls.late} muộn • {cls.excused} phép • {cls.absent}{' '}
                      vắng
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-black text-stone-900 dark:text-white">
                      {cls.conduct.score !== null ? `${cls.conduct.score}/10` : '—'}
                    </p>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${getStandingBadgeClasses(cls.conduct.color)}`}
                    >
                      {cls.conduct.labelVi}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* History List */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white tracking-tight flex items-center gap-2">
                <ClockIcon className="w-5 h-5 text-emerald-500" />
                Lịch sử điểm danh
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
              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 p-4 shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                      Từ ngày
                    </label>
                    <Input
                      type="date"
                      value={filters.startDate}
                      className="rounded-xl text-xs h-9"
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, startDate: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                      Đến ngày
                    </label>
                    <Input
                      type="date"
                      value={filters.endDate}
                      className="rounded-xl text-xs h-9"
                      onChange={(e) => setFilters((prev) => ({ ...prev, endDate: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-stone-400">
                      {t('common.status')}
                    </label>
                    <Select
                      value={filters.status}
                      className="rounded-xl text-xs h-9"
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

            {attendanceRecords.length === 0 ? (
              <div className="bg-white dark:bg-stone-900 rounded-2xl border-2 border-dashed border-stone-200 dark:border-white/10 p-12 text-center">
                <EmptyState
                  icon={<CalendarDaysIcon className="w-12 h-12 text-stone-300 mx-auto mb-4" />}
                  title="Chưa có dữ liệu điểm danh"
                  description="Các buổi học sau khi giáo viên điểm danh sẽ hiển thị tại đây."
                />
              </div>
            ) : (
              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-sm overflow-hidden">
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
                              className="hover:bg-emerald-50/20 dark:hover:bg-emerald-950/20 transition-colors"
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

  // TEACHER / STAFF / ADMIN OPERATIONAL HUB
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

  const isMgmtRole = Boolean(todayOverview?.is_management);

  return (
    <div className="min-h-screen bg-transparent py-4 sm:py-8 px-3 sm:px-6 lg:px-10 pb-28 md:pb-12">
      <div className="max-w-[1600px] mx-auto space-y-6 sm:space-y-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 glass-premium p-5 sm:p-8 rounded-2xl sm:rounded-3xl border border-emerald-500/10 shadow-2xl relative overflow-hidden">
          <div className="relative z-10">
            <h1 className="text-2xl sm:text-4xl font-black tracking-tighter text-stone-900 dark:text-white flex items-center gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 bg-emerald-500/10 rounded-2xl">
                <AcademicCapIcon className="w-6 h-6 sm:w-8 sm:h-8 text-emerald-600 dark:text-emerald-400" />
              </div>
              {t('attendance.dashboard.title')}
            </h1>
            <p className="mt-2 text-xs sm:text-sm font-medium text-stone-500 dark:text-stone-400 max-w-xl leading-relaxed">
              {isMgmtRole
                ? 'Theo dõi tiến độ điểm danh toàn trung tâm hôm nay, liên hệ phụ huynh học sinh vắng và xem điểm chuyên cần.'
                : 'Điểm danh nhanh các ca dạy hôm nay và theo dõi chuyên cần lớp phụ trách.'}
            </p>
          </div>
          {todayOverview && (
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
                <p className="text-lg font-black text-emerald-600">
                  {todayOverview.marked_today_count}/{todayOverview.scheduled_today_count}
                </p>
                <p className="text-[10px] font-bold uppercase text-stone-500">Ca đã điểm danh</p>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <p className="text-lg font-black text-amber-600">
                  {todayOverview.unmarked_today_count}
                </p>
                <p className="text-[10px] font-bold uppercase text-stone-500">Chưa điểm danh</p>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
          {sections.map((section) => (
            <Link key={section.href} href={section.href} className="group">
              <Card className="h-full glass-premium hover-up transition-all border border-stone-200/80 dark:border-white/10 shadow-xl rounded-2xl sm:rounded-3xl overflow-hidden relative">
                <CardBody className="flex flex-col items-center text-center p-6 sm:p-8 relative">
                  <div
                    className={`p-4 rounded-2xl mb-4 transition-all group-hover:scale-105 border ${section.color}`}
                  >
                    <section.icon className="w-8 h-8" />
                  </div>
                  <h3 className="text-base font-black text-stone-900 dark:text-white mb-1.5 tracking-tight uppercase">
                    {section.title}
                  </h3>
                  <p className="text-stone-500 dark:text-stone-400 text-xs leading-relaxed">
                    {section.description}
                  </p>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>

        {/* Today's Class Attendance Progress */}
        {todayOverview &&
          todayOverview.classes.length > 0 &&
          (() => {
            const visibleTodayClasses =
              showAllTodayClasses || todayOverview.classes.length <= 24
                ? todayOverview.classes
                : todayOverview.classes.slice(0, 24);
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <h2 className="text-base sm:text-lg font-black text-stone-900 dark:text-white tracking-tight flex items-center gap-2.5">
                    <ClipboardDocumentCheckIcon className="w-5 h-5 text-emerald-500" />
                    Tiến độ điểm danh hôm nay ({todayOverview.date}) •{' '}
                    {todayOverview.classes.length} lớp
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {visibleTodayClasses.map((cls) => (
                    <div
                      key={cls.id}
                      className="bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200/80 dark:border-white/10 shadow-xs flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-black text-stone-900 dark:text-white uppercase text-xs truncate">
                            {cls.name}
                          </p>
                          {cls.scheduled_today && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                              Hôm nay
                            </span>
                          )}
                          {cls.is_marked ? (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              Đã điểm danh
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              Chưa điểm danh
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 truncate">
                          {cls.is_marked
                            ? `${cls.present_count} có mặt • ${cls.late_count} muộn • ${cls.absent_count} vắng`
                            : `${cls.enrolled_count} học sinh${cls.start_time ? ` • ${cls.start_time.slice(0, 5)}` : ''}`}
                        </p>
                      </div>
                      {canMark && (
                        <Link
                          href={`/dashboard/attendance/mark?classId=${cls.id}`}
                          className="p-2.5 bg-stone-50 dark:bg-stone-800 text-stone-600 dark:text-stone-300 rounded-xl hover:bg-emerald-600 hover:text-white transition-all shadow-xs shrink-0"
                          title={cls.is_marked ? 'Cập nhật điểm danh' : 'Điểm danh lớp này'}
                        >
                          <PencilSquareIcon className="w-4 h-4" />
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
                {todayOverview.classes.length > 24 && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllTodayClasses((prev) => !prev)}
                      className="px-4 py-2 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-stone-900 text-xs font-bold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      {showAllTodayClasses
                        ? 'Thu gọn danh sách lớp'
                        : `Xem tất cả ${todayOverview.classes.length} lớp`}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

        {/* Receptionist / Admin: Absent & Late Today with Parent Phone */}
        {isMgmtRole && todayOverview && todayOverview.absent_today.length > 0 && (
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-rose-200/80 dark:border-rose-900/40 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-100 dark:border-white/5 flex items-center gap-2.5 bg-rose-50/50 dark:bg-rose-950/20">
              <ExclamationTriangleIcon className="w-5 h-5 text-rose-500" />
              <h2 className="text-sm sm:text-base font-black text-stone-900 dark:text-white">
                Học sinh vắng / đi muộn hôm nay ({todayOverview.absent_today.length})
              </h2>
            </div>
            <div className="divide-y divide-stone-100 dark:divide-white/5">
              {todayOverview.absent_today.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900 dark:text-white">
                      {item.student_name}
                      {item.student_code && (
                        <span className="ml-1.5 font-mono text-stone-400">{item.student_code}</span>
                      )}
                      <span className="ml-2 text-stone-500 font-medium">• {item.class_name}</span>
                    </p>
                    {item.remarks && (
                      <p className="text-[11px] text-stone-500 italic mt-0.5">{item.remarks}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <Badge variant={item.status === 'absent' ? 'danger' : 'warning'}>
                      {item.status === 'absent' ? 'Vắng' : 'Đi muộn'}
                    </Badge>
                    {item.parent_phone ? (
                      <a
                        href={`tel:${item.parent_phone}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold hover:underline"
                      >
                        <PhoneIcon className="w-3.5 h-3.5" />
                        <span>
                          {item.parent_name ? `${item.parent_name}: ` : ''}
                          {item.parent_phone}
                        </span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-stone-400">Chưa có SĐT PH</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
