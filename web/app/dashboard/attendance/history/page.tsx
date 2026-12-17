'use client';

import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/contexts/I18nContext';
import { apiFetch } from '@/lib/api/client';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import Badge from '@/components/ui/badge';
import { usePermissions } from '@/hooks/usePermissions';
import { useProfile } from '@/hooks/useProfile';
import { cn } from '@/lib/utils';
import { calculateAttendanceRate } from '@/lib/attendance/metrics';
import { addDaysToDateOnly, getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import {
  CalendarIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentTextIcon,
  ArrowDownTrayIcon,
  UserCircleIcon,
  AcademicCapIcon,
  ClockIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  XCircleIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
  Squares2X2Icon,
  TableCellsIcon,
  UserGroupIcon,
  ChartBarIcon,
  EyeIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'react-hot-toast';
import PageGuard from '@/components/PageGuard';

interface AttendanceRecord {
  id: string;
  student_id: string;
  class_id: string;
  date: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  notes?: string | null;
  remarks?: string | null;
  created_at?: string;
  student?: {
    id?: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
    student_id?: string;
    student_code?: string;
    email?: string;
    student_profiles?: Array<{ student_code?: string }> | { student_code?: string };
  };
  class?: {
    id?: string;
    name?: string;
  };
}

interface ClassOption {
  id: string;
  name: string;
}

export default function AttendanceHistoryPage() {
  return (
    <PageGuard permissions={['attendance.view', 'classes.view']} requireAll>
      <AttendanceHistoryContent />
    </PageGuard>
  );
}

function AttendanceHistoryContent() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-transparent flex items-center justify-center">
          <div className="animate-spin h-8 w-8 border-4 border-emerald-500 border-t-transparent rounded-full shadow-lg" />
        </div>
      }
    >
      <AttendanceHistoryPageContent />
    </Suspense>
  );
}

function AttendanceHistoryPageContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isStudent, loading: permsLoading } = usePermissions();
  const { profile } = useProfile();

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'cards'>('auto');

  // Selected Record for Detail Modal
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);

  // Filters
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeDatePreset, setActiveDatePreset] = useState<'all' | 'today' | '7days' | 'month'>(
    'all'
  );

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 20;
  const recordsRequestIdRef = useRef(0);

  const loadClasses = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiFetch('/api/classes/my-classes', { signal });
      if (response.ok) {
        const data = await response.json();
        if (!signal?.aborted) setClasses(data.classes || data.data || []);
      }
    } catch (error) {
      if (signal?.aborted) return;
      console.error('Failed to load classes:', error);
    }
  }, []);

  const fetchRecordsData = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++recordsRequestIdRef.current;
      try {
        const params = new URLSearchParams();
        if (selectedClass) params.append('classId', selectedClass);
        if (selectedStatus) params.append('status', selectedStatus);
        if (startDate) params.append('from_date', startDate);
        if (endDate) params.append('to_date', endDate);
        params.append('page', page.toString());
        params.append('limit', limit.toString());

        const response = await apiFetch(`/api/attendance/reports?${params}`, { signal });
        if (response.ok) {
          const data = await response.json();
          if (signal?.aborted || requestId !== recordsRequestIdRef.current) return;
          setRecords(data.data || []);
          const total = data.total || data.data?.length || 0;
          setTotalPages(Math.max(1, Math.ceil(total / limit)));
        }
      } catch (error) {
        if (signal?.aborted || requestId !== recordsRequestIdRef.current) return;
        console.error('Failed to load records:', error);
        toast.error(t('common.error'));
      } finally {
        if (!signal?.aborted && requestId === recordsRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [selectedClass, selectedStatus, startDate, endDate, page, t]
  );

  const loadRecords = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      await fetchRecordsData(signal);
    },
    [fetchRecordsData]
  );

  useEffect(() => {
    if (permsLoading) return;

    const controller = new AbortController();
    void (async () => {
      await loadClasses(controller.signal);
    })();
    return () => controller.abort();
  }, [permsLoading, loadClasses]);

  useEffect(() => {
    if (permsLoading) return;

    const controller = new AbortController();
    void (async () => {
      await fetchRecordsData(controller.signal);
    })();
    return () => controller.abort();
  }, [permsLoading, fetchRecordsData]);

  // Helper functions to reliably extract student name & code
  const getStudentName = useCallback(
    (record: AttendanceRecord) => {
      if (record.student?.full_name?.trim()) return record.student.full_name.trim();
      if (record.student?.first_name || record.student?.last_name) {
        return `${record.student.last_name || ''} ${record.student.first_name || ''}`.trim();
      }
      if (isStudent && profile?.full_name) return profile.full_name;
      return record.student?.email || 'Học sinh';
    },
    [isStudent, profile]
  );

  const getStudentCode = useCallback(
    (record: AttendanceRecord) => {
      if (record.student?.student_code) return record.student.student_code;
      const sp = record.student?.student_profiles;
      if (Array.isArray(sp) && sp[0]?.student_code) return sp[0].student_code;
      if (sp && !Array.isArray(sp) && sp.student_code) return sp.student_code;
      if (record.student?.student_id) return record.student.student_id;
      if (isStudent && (profile as any)?.student_code) return (profile as any).student_code;
      return 'BH-ID';
    },
    [isStudent, profile]
  );

  const filteredRecords = useMemo(() => {
    if (!searchQuery.trim()) return records;
    const query = searchQuery.toLowerCase().trim();
    return records.filter((record) => {
      const name = getStudentName(record).toLowerCase();
      const code = getStudentCode(record).toLowerCase();
      const className = (record.class?.name || '').toLowerCase();
      return name.includes(query) || code.includes(query) || className.includes(query);
    });
  }, [records, searchQuery, getStudentName, getStudentCode]);

  // Summary Metrics of current dataset
  const metrics = useMemo(() => {
    const total = filteredRecords.length;
    const present = filteredRecords.filter((r) => r.status === 'present').length;
    const absent = filteredRecords.filter((r) => r.status === 'absent').length;
    const late = filteredRecords.filter((r) => r.status === 'late').length;
    const excused = filteredRecords.filter((r) => r.status === 'excused').length;
    const rate = calculateAttendanceRate(present, late, total);
    return { total, present, absent, late, excused, rate };
  }, [filteredRecords]);

  // Quick Date Preset Filter Handlers
  const handleDatePreset = (preset: 'all' | 'today' | '7days' | 'month') => {
    setActiveDatePreset(preset);
    const todayStr = getCurrentDateOnly();

    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === '7days') {
      setStartDate(addDaysToDateOnly(todayStr, -7));
      setEndDate(todayStr);
    } else if (preset === 'month') {
      setStartDate(`${todayStr.slice(0, 7)}-01`);
      setEndDate(todayStr);
    }
    setPage(1);
  };

  // Export CSV with UTF-8 BOM for Excel compatibility
  const handleExportCSV = () => {
    if (filteredRecords.length === 0) {
      toast.error(t('common.noData'));
      return;
    }
    setExporting(true);
    try {
      const headers = ['Ngày học', 'Học sinh', 'Mã học sinh', 'Lớp học', 'Trạng thái', 'Ghi chú'];
      const statusLabels: Record<string, string> = {
        present: 'Có mặt',
        absent: 'Vắng mặt',
        late: 'Đi muộn',
        excused: 'Có phép',
      };

      const rows = filteredRecords.map((r) => {
        const dateFormatted = new Date(r.date).toLocaleDateString('vi-VN');
        const studentName = getStudentName(r);
        const studentCode = getStudentCode(r);
        const className = r.class?.name || 'N/A';
        const status = statusLabels[r.status] || r.status;
        const note = r.notes || r.remarks || '';
        return [dateFormatted, studentName, studentCode, className, status, note];
      });

      const csvContent =
        '\uFEFF' +
        [headers.join(','), ...rows.map((row) => row.map((cell) => `"${cell}"`).join(','))].join(
          '\n'
        );

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `lich-su-diem-danh-${getCurrentDateOnly()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('Đã tải xuống file CSV thành công!');
    } catch (err) {
      console.error('Export failed:', err);
      toast.error(t('common.error'));
    } finally {
      setExporting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { variant: any; label: string; icon: any }> = {
      present: { variant: 'success', label: 'Có mặt', icon: CheckCircleIcon },
      absent: { variant: 'danger', label: 'Vắng mặt', icon: XCircleIcon },
      late: { variant: 'warning', label: 'Đi muộn', icon: ClockIcon },
      excused: { variant: 'info', label: 'Có phép', icon: ExclamationCircleIcon },
    };
    const config = variants[status] || { variant: 'default', label: status, icon: ClockIcon };
    const Icon = config.icon;

    return (
      <Badge
        variant={config.variant}
        className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap"
      >
        <Icon className="w-3.5 h-3.5" />
        <span>{config.label}</span>
      </Badge>
    );
  };

  const getWeekdayName = (dateStr: string) => {
    const dateObj = new Date(dateStr);
    const day = dateObj.getDay();
    const weekdays = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
    return weekdays[day] || '';
  };

  if (permsLoading) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-emerald-500 border-t-transparent rounded-full shadow-lg" />
      </div>
    );
  }

  const hasActiveFilters = Boolean(
    selectedClass || selectedStatus || startDate || endDate || searchQuery
  );

  return (
    <div className="min-h-screen bg-transparent py-3 sm:py-6 px-2.5 sm:px-6 lg:px-8 pb-28 md:pb-16 font-Be_Vietnam_Pro">
      <div className="max-w-[1600px] mx-auto space-y-3.5 sm:space-y-4 relative z-10">
        {/* ── HEADER CARD ── */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200/80 dark:border-white/10 p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => router.push('/dashboard/attendance')}
                className="p-2 sm:p-2.5 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 rounded-xl text-stone-600 dark:text-stone-300 transition-all cursor-pointer shrink-0 mt-0.5 sm:mt-0"
                title={t('attendance.mark.backToDashboard')}
              >
                <ArrowLeftIcon className="w-4 h-4" />
              </button>
              <div className="flex items-start sm:items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0">
                  <ClockIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl md:text-2xl font-black tracking-tight text-stone-900 dark:text-white uppercase leading-tight sm:leading-none break-words">
                    {isStudent ? t('attendance.history.title') : t('attendance.history.adminTitle')}
                  </h1>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 sm:line-clamp-none max-w-xl">
                    {isStudent
                      ? t('attendance.history.description')
                      : t('attendance.history.adminDescription')}
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions (Export + Refresh + View Toggle) */}
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end pt-1 sm:pt-0">
              {/* View Mode Toggle */}
              <div className="hidden sm:inline-flex p-0.5 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cn(
                    'p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    viewMode === 'table' || viewMode === 'auto'
                      ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-white shadow-xs'
                      : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                  )}
                  title="Xem dạng Bảng"
                >
                  <TableCellsIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={cn(
                    'p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    viewMode === 'cards'
                      ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-white shadow-xs'
                      : 'text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                  )}
                  title="Xem dạng Thẻ"
                >
                  <Squares2X2Icon className="w-4 h-4" />
                </button>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadRecords()}
                disabled={loading}
                className="rounded-xl border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 h-9 px-3 text-xs font-black uppercase tracking-wider cursor-pointer"
                title="Tải lại dữ liệu"
              >
                <ArrowPathIcon
                  className={cn('w-3.5 h-3.5', loading && 'animate-spin', 'sm:mr-1')}
                />
                <span className="hidden sm:inline">Làm mới</span>
              </Button>

              <Button
                variant="primary"
                size="sm"
                onClick={handleExportCSV}
                disabled={exporting || filteredRecords.length === 0}
                className="flex-1 sm:flex-initial justify-center rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white h-9 px-3 sm:px-4 text-xs font-black uppercase tracking-wider shadow-sm shadow-emerald-500/20 cursor-pointer"
              >
                <ArrowDownTrayIcon className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                <span className="whitespace-nowrap">Xuất CSV</span>
              </Button>
            </div>
          </div>

          {/* KPI Live Metric Bar (Touch scroll with hidden scrollbar) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 border-t border-stone-100 dark:border-white/5 text-xs font-black no-scrollbar [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 flex items-center gap-1.5 shrink-0 border border-stone-200/40 dark:border-white/5 whitespace-nowrap">
              <UserGroupIcon className="w-3.5 h-3.5 text-stone-500" />
              <span>
                Tổng bản ghi:{' '}
                <strong className="font-mono text-stone-900 dark:text-white">
                  {metrics.total}
                </strong>
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/40 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                Có mặt:{' '}
                <strong className="font-mono text-emerald-800 dark:text-emerald-200">
                  {metrics.present}
                </strong>
              </span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200/60 dark:border-rose-800/40 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <XCircleIcon className="w-3.5 h-3.5 text-rose-600" />
              <span>
                Vắng:{' '}
                <strong className="font-mono text-rose-800 dark:text-rose-200">
                  {metrics.absent}
                </strong>
              </span>
            </div>
            {metrics.late > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-800/40 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <ClockIcon className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  Muộn:{' '}
                  <strong className="font-mono text-amber-800 dark:text-amber-200">
                    {metrics.late}
                  </strong>
                </span>
              </div>
            )}
            {metrics.excused > 0 && (
              <div className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/40 flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <ExclamationCircleIcon className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  Có phép:{' '}
                  <strong className="font-mono text-blue-800 dark:text-blue-200">
                    {metrics.excused}
                  </strong>
                </span>
              </div>
            )}
            <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 flex items-center gap-1.5 shrink-0 ml-auto whitespace-nowrap">
              <ChartBarIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Tỷ lệ có mặt:</span>
              <strong className="text-emerald-700 dark:text-emerald-300 font-mono text-sm">
                {metrics.rate}%
              </strong>
            </div>
          </div>
        </div>

        {/* ── 5-COLUMN BALANCED FILTERS PANEL WITH QUICK PRESETS ── */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200/80 dark:border-white/10 p-4 sm:p-5 shadow-sm space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* 1. Search Box */}
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 ml-0.5">
                Tìm kiếm
              </label>
              <div className="relative">
                <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                <Input
                  type="text"
                  placeholder="Tên HS, mã HS, lớp..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-10 bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-900 dark:text-white rounded-xl text-xs font-semibold placeholder:text-stone-400"
                />
              </div>
            </div>

            {/* 2. Class Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 ml-0.5">
                Lớp học
              </label>
              <div className="relative">
                <AcademicCapIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none" />
                <Select
                  value={selectedClass}
                  onChange={(e: any) => {
                    setSelectedClass(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 h-10 bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-900 dark:text-white rounded-xl text-xs font-semibold tracking-tight"
                >
                  <option value="">Tất cả lớp học</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* 3. Status Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 ml-0.5">
                Trạng thái
              </label>
              <Select
                value={selectedStatus}
                onChange={(e: any) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="h-10 bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-900 dark:text-white rounded-xl text-xs font-semibold tracking-tight"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="present">Có mặt</option>
                <option value="absent">Vắng mặt</option>
                <option value="late">Đi muộn</option>
                <option value="excused">Có phép</option>
              </Select>
            </div>

            {/* 4. Start Date */}
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 ml-0.5 flex items-center gap-1">
                <CalendarIcon className="w-3 h-3 text-stone-400" /> Từ ngày
              </label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActiveDatePreset('all');
                  setPage(1);
                }}
                className="h-10 bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-900 dark:text-white rounded-xl text-xs font-semibold"
              />
            </div>

            {/* 5. End Date */}
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-stone-400 dark:text-stone-500 ml-0.5 flex items-center gap-1">
                <CalendarIcon className="w-3 h-3 text-stone-400" /> Đến ngày
              </label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActiveDatePreset('all');
                  setPage(1);
                }}
                className="h-10 bg-stone-50 dark:bg-stone-800 border-stone-200 dark:border-white/10 text-stone-900 dark:text-white rounded-xl text-xs font-semibold"
              />
            </div>
          </div>

          {/* Quick Date Presets & Filter Reset Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-stone-100 dark:border-white/5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 mr-1">
                Lọc nhanh:
              </span>
              <button
                type="button"
                onClick={() => handleDatePreset('all')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                  activeDatePreset === 'all' && !startDate && !endDate
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                )}
              >
                Tất cả thời gian
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('today')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                  activeDatePreset === 'today'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                )}
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('7days')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                  activeDatePreset === '7days'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                )}
              >
                7 ngày qua
              </button>
              <button
                type="button"
                onClick={() => handleDatePreset('month')}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                  activeDatePreset === 'month'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                )}
              >
                Tháng này
              </button>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-stone-400 dark:text-stone-500">
                  {filteredRecords.length} kết quả
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClass('');
                    setSelectedStatus('');
                    setStartDate('');
                    setEndDate('');
                    setSearchQuery('');
                    setActiveDatePreset('all');
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 text-xs font-black uppercase tracking-wider px-2 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer"
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                  <span>Xóa bộ lọc</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── RESULTS SECTION ── */}
        <div className="space-y-3">
          {loading && filteredRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-stone-900 rounded-3xl border border-stone-200/80 dark:border-white/10 space-y-3">
              <div className="w-10 h-10 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin shadow-sm" />
              <p className="text-stone-400 font-black uppercase tracking-widest text-xs">
                {t('attendance.history.fetching')}
              </p>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-stone-900 rounded-3xl border border-dashed border-stone-200 dark:border-white/10 text-center p-6">
              <div className="w-16 h-16 bg-stone-100 dark:bg-stone-800 rounded-2xl flex items-center justify-center mb-3">
                <CalendarIcon className="w-8 h-8 text-stone-400" />
              </div>
              <h3 className="text-stone-900 dark:text-white font-black uppercase text-base">
                {t('attendance.history.noData')}
              </h3>
              <p className="text-stone-400 text-xs font-medium mt-1 max-w-sm">
                {t('attendance.history.noDataDesc')}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadRecords()}
                className="mt-4 rounded-xl px-4 border-stone-200 dark:border-white/10 font-bold uppercase text-xs"
              >
                {t('attendance.history.reload')}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* 1. MOBILE CARDS VIEW (md:hidden or forced by viewMode === 'cards') */}
              <div
                className={cn(
                  'space-y-2.5',
                  viewMode === 'table' ? 'hidden' : viewMode === 'cards' ? 'block' : 'md:hidden'
                )}
              >
                {filteredRecords.map((record) => {
                  const isPresent = record.status === 'present';
                  const isAbsent = record.status === 'absent';
                  const isLate = record.status === 'late';
                  const noteText = record.notes || record.remarks;
                  const weekday = getWeekdayName(record.date);
                  const studentName = getStudentName(record);
                  const studentCode = getStudentCode(record);

                  return (
                    <div
                      key={record.id}
                      onClick={() => setSelectedRecord(record)}
                      className={cn(
                        'bg-white dark:bg-stone-900 p-4 rounded-2xl border shadow-xs transition-all space-y-3 cursor-pointer hover:shadow-md',
                        isPresent
                          ? 'border-emerald-200/80 dark:border-emerald-900/40 bg-emerald-50/10'
                          : isAbsent
                            ? 'border-rose-200/80 dark:border-rose-900/40 bg-rose-50/10'
                            : isLate
                              ? 'border-amber-200/80 dark:border-amber-900/40 bg-amber-50/10'
                              : 'border-stone-200/80 dark:border-white/10'
                      )}
                    >
                      {/* Top Header: Student Info + Status Badge */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black text-xs shrink-0 uppercase border border-emerald-300/30">
                            {studentName.substring(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-stone-900 dark:text-white text-sm uppercase tracking-tight truncate">
                              {studentName}
                            </div>
                            <div className="text-[10px] font-bold text-stone-400 font-mono flex items-center gap-1.5 mt-0.5">
                              <span className="px-1.5 py-0.2 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400">
                                {studentCode}
                              </span>
                              <span>•</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold uppercase">
                                {record.class?.name || '10A1'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div>{getStatusBadge(record.status)}</div>
                      </div>

                      {/* Middle Row: Date & Class */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-white/5 text-xs">
                        <div className="flex items-center gap-1.5 text-stone-600 dark:text-stone-300 font-medium">
                          <CalendarIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span className="font-bold font-mono">
                            {new Date(record.date).toLocaleDateString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-bold text-[10px]">
                            {weekday}
                          </span>
                        </div>
                        <span className="text-[11px] font-black text-emerald-600 dark:text-emerald-400 uppercase flex items-center gap-1">
                          Chi tiết <EyeIcon className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      {/* Notes (if any) */}
                      {noteText && (
                        <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-100 dark:border-white/5 flex items-start gap-2 text-xs text-stone-600 dark:text-stone-300">
                          <DocumentTextIcon className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span className="italic">{noteText}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 2. DESKTOP TABLE VIEW (hidden md:block or forced by viewMode === 'table') */}
              <div
                className={cn(
                  'bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl border border-stone-200/80 dark:border-white/10 shadow-sm overflow-hidden',
                  viewMode === 'cards'
                    ? 'hidden'
                    : viewMode === 'table'
                      ? 'block'
                      : 'hidden md:block'
                )}
              >
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-stone-50/90 dark:bg-stone-800/80 border-b border-stone-100 dark:border-white/5">
                        <th className="px-5 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400">
                          {t('attendance.history.table.time')}
                        </th>
                        <th className="px-5 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400">
                          {t('attendance.history.table.student')}
                        </th>
                        <th className="px-5 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400">
                          {t('attendance.history.table.class')}
                        </th>
                        <th className="px-5 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400 text-center">
                          {t('attendance.history.table.status')}
                        </th>
                        <th className="px-5 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400">
                          {t('attendance.history.table.notes')}
                        </th>
                        <th className="px-4 py-3.5 text-[10px] font-black uppercase tracking-wider text-stone-400 text-center">
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                      {filteredRecords.map((record) => {
                        const noteText = record.notes || record.remarks;
                        const weekday = getWeekdayName(record.date);
                        const studentName = getStudentName(record);
                        const studentCode = getStudentCode(record);

                        return (
                          <tr
                            key={record.id}
                            className="hover:bg-emerald-50/20 dark:hover:bg-emerald-950/20 transition-colors group"
                          >
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-black text-stone-900 dark:text-white uppercase font-mono">
                                  {new Date(record.date).toLocaleDateString('vi-VN', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                  })}
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 font-bold text-[10px] uppercase">
                                  {weekday}
                                </span>
                              </div>
                            </td>

                            {/* ALWAYS DISPLAY STUDENT NAME & CODE */}
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-black text-xs uppercase shrink-0 border border-emerald-300/30">
                                  {studentName.substring(0, 2)}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-black text-stone-900 dark:text-white uppercase tracking-tight truncate">
                                    {studentName}
                                  </div>
                                  <div className="text-[10px] font-mono text-stone-400 flex items-center gap-1 mt-0.5">
                                    <UserCircleIcon className="w-3 h-3" />
                                    <span>{studentCode}</span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-4">
                              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-stone-100 dark:bg-stone-800/80 text-stone-800 dark:text-stone-200 border border-stone-200/50 dark:border-white/5">
                                <AcademicCapIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="text-xs font-black uppercase">
                                  {record.class?.name || 'Lớp học'}
                                </span>
                              </div>
                            </td>

                            <td className="px-5 py-4 text-center">
                              {getStatusBadge(record.status)}
                            </td>

                            <td className="px-5 py-4">
                              <div className="flex items-center gap-1.5">
                                <DocumentTextIcon
                                  className={cn(
                                    'w-3.5 h-3.5 shrink-0',
                                    noteText
                                      ? 'text-emerald-500'
                                      : 'text-stone-300 dark:text-stone-600'
                                  )}
                                />
                                <span
                                  className={cn(
                                    'text-xs max-w-[220px] truncate',
                                    noteText
                                      ? 'text-stone-700 dark:text-stone-300'
                                      : 'text-stone-400 dark:text-stone-500 italic'
                                  )}
                                >
                                  {noteText || 'Không có ghi chú'}
                                </span>
                              </div>
                            </td>

                            <td className="px-4 py-4 text-center">
                              <button
                                type="button"
                                onClick={() => setSelectedRecord(record)}
                                className="p-1.5 rounded-lg bg-stone-100 hover:bg-emerald-50 dark:bg-stone-800 dark:hover:bg-emerald-950/40 text-stone-600 hover:text-emerald-600 dark:text-stone-300 dark:hover:text-emerald-400 transition-all cursor-pointer shadow-xs"
                                title="Xem chi tiết bản ghi điểm danh"
                              >
                                <EyeIcon className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* ── PAGINATION BAR ── */}
              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-white/10 p-3 flex items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-2 text-stone-500 dark:text-stone-400 font-black uppercase text-[10px] tracking-wider">
                  <span>Trang</span>
                  <div className="h-7 min-w-[28px] px-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 rounded-lg flex items-center justify-center text-xs font-mono font-black border border-emerald-500/20">
                    {page}
                  </div>
                  <span>/ {totalPages}</span>
                </div>

                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPage((p) => Math.max(1, p - 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={page <= 1}
                    className="h-8 w-8 flex items-center justify-center rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-white/10 text-stone-700 dark:text-stone-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 disabled:opacity-20 disabled:pointer-events-none transition-all cursor-pointer shadow-xs active:scale-95"
                    title="Trang trước"
                  >
                    <ChevronLeftIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    disabled={page >= totalPages}
                    className="h-8 w-8 flex items-center justify-center rounded-xl bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-white/10 text-stone-700 dark:text-stone-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-600 disabled:opacity-20 disabled:pointer-events-none transition-all cursor-pointer shadow-xs active:scale-95"
                    title="Trang sau"
                  >
                    <ChevronRightIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── DETAILED ATTENDANCE RECORD MODAL ── */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div
            className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-white/10 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5 animate-scale-in relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 blur-3xl rounded-full pointer-events-none" />

            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-white/5 relative z-10">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl">
                  <InformationCircleIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-stone-900 dark:text-white">
                    Chi tiết điểm danh
                  </h3>
                  <p className="text-[11px] text-stone-400 font-medium">
                    Thông tin phiên điểm danh của học sinh
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 text-stone-500 dark:text-stone-400 transition-all cursor-pointer"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>

            {/* Student Profile Card in Modal */}
            <div className="p-4 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/60 dark:border-white/5 flex items-center justify-between gap-3 relative z-10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm uppercase shadow-sm shrink-0">
                  {getStudentName(selectedRecord).substring(0, 2)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-black text-stone-900 dark:text-white uppercase tracking-tight truncate">
                    {getStudentName(selectedRecord)}
                  </div>
                  <div className="text-xs font-mono text-stone-400 flex items-center gap-1.5 mt-0.5">
                    <UserCircleIcon className="w-3.5 h-3.5 text-stone-400" />
                    <span>Mã HS: {getStudentCode(selectedRecord)}</span>
                  </div>
                </div>
              </div>
              <div className="shrink-0">{getStatusBadge(selectedRecord.status)}</div>
            </div>

            {/* Attendance Details Grid */}
            <div className="grid grid-cols-2 gap-3 relative z-10 text-xs">
              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-100 dark:border-white/5 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 flex items-center gap-1">
                  <CalendarIcon className="w-3.5 h-3.5" /> Ngày điểm danh
                </span>
                <p className="font-bold text-stone-900 dark:text-white text-sm">
                  {new Date(selectedRecord.date).toLocaleDateString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  })}
                </p>
                <p className="text-[10px] text-stone-400 uppercase font-semibold">
                  {getWeekdayName(selectedRecord.date)}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-100 dark:border-white/5 space-y-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 flex items-center gap-1">
                  <AcademicCapIcon className="w-3.5 h-3.5" /> Lớp học
                </span>
                <p className="font-black text-emerald-600 dark:text-emerald-400 text-sm uppercase">
                  {selectedRecord.class?.name || '10A1'}
                </p>
                <p className="text-[10px] text-stone-400 uppercase font-semibold">
                  Trung tâm GD Bùi Hoàng
                </p>
              </div>
            </div>

            {/* Notes Section */}
            <div className="p-4 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-100 dark:border-white/5 space-y-1.5 relative z-10">
              <span className="text-[10px] font-black uppercase tracking-wider text-stone-400 flex items-center gap-1">
                <DocumentTextIcon className="w-3.5 h-3.5" /> Ghi chú từ giáo viên
              </span>
              <p className="text-xs text-stone-700 dark:text-stone-300 italic leading-relaxed">
                {selectedRecord.notes ||
                  selectedRecord.remarks ||
                  'Không có ghi chú đặc biệt cho buổi học này.'}
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex justify-end pt-2 relative z-10">
              <Button
                variant="secondary"
                onClick={() => setSelectedRecord(null)}
                className="rounded-xl px-5 h-9 font-bold uppercase text-xs cursor-pointer"
              >
                Đóng
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
