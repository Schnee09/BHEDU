'use client';

import React, { memo } from 'react';
import { useFetch } from '@/hooks/useFetch';
import { Card, CardHeader, CardBody } from '@/components/ui/Card';
import { CheckCircle2, XCircle, AlertCircle, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChildAttendanceTodayWidgetProps {
  childId: string;
}

type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

interface AttendanceRecord {
  id: string;
  classId: string;
  className: string;
  status: AttendanceStatus;
}

interface AttendanceTodayData {
  marked: boolean;
  status: AttendanceStatus | 'multiple' | 'unknown';
  records: AttendanceRecord[];
}

const statusDisplay: Record<
  AttendanceStatus,
  { label: string; icon: typeof CheckCircle2; className: string; iconClassName: string }
> = {
  present: {
    label: 'Có mặt',
    icon: CheckCircle2,
    className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
    iconClassName: 'text-emerald-500',
  },
  absent: {
    label: 'Vắng',
    icon: XCircle,
    className: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
    iconClassName: 'text-rose-500',
  },
  late: {
    label: 'Đi muộn',
    icon: AlertCircle,
    className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
    iconClassName: 'text-amber-500',
  },
  excused: {
    label: 'Có phép',
    icon: AlertCircle,
    className: 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300',
    iconClassName: 'text-blue-500',
  },
};

const ChildAttendanceTodayWidget = memo(function ChildAttendanceTodayWidget({
  childId,
}: ChildAttendanceTodayWidgetProps) {
  const { data, loading } = useFetch<AttendanceTodayData>(
    childId ? `/api/parent/child/${childId}/attendance-today` : null
  );

  const getStatusDisplay = () => {
    if (loading) {
      return (
        <div className="flex flex-col items-center justify-center p-6 space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-stone-200 dark:border-stone-850 border-t-amber-500 animate-spin" />
        </div>
      );
    }

    if (data?.records?.length) {
      return (
        <div className="w-full space-y-2 p-4" role="list" aria-label="Điểm danh theo lớp hôm nay">
          {data.records.map((record) => {
            const display = statusDisplay[record.status] || statusDisplay.excused;
            const StatusIcon = display.icon;
            return (
              <div
                key={record.id}
                role="listitem"
                className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-white/5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <StatusIcon
                    className={cn('h-5 w-5 shrink-0', display.iconClassName)}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-semibold text-stone-800 dark:text-stone-100">
                    {record.className}
                  </span>
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2.5 py-1 text-xs font-bold',
                    display.className
                  )}
                >
                  {display.label}
                </span>
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
        <div className="p-3 bg-stone-500/10 rounded-2xl">
          <AlertCircle className="w-8 h-8 text-stone-400" />
        </div>
        <div>
          <h4 className="font-serif font-black text-stone-600 dark:text-stone-400 text-lg uppercase tracking-tight">
            Chưa điểm danh
          </h4>
          <p className="text-xs text-stone-400 dark:text-stone-500 font-bold uppercase tracking-widest mt-1">
            Chưa ghi nhận ca học hôm nay
          </p>
        </div>
      </div>
    );
  };

  return (
    <Card padding="p-0" className="h-full">
      <CardHeader className="flex items-center justify-between border-b border-stone-200/50 dark:border-white/5 bg-stone-50/50 dark:bg-white/5">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 rounded-xl shadow-accent-glow">
            <Calendar className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h3 className="font-serif font-black text-lg text-stone-900 dark:text-white uppercase tracking-tight">
              Điểm danh hôm nay
            </h3>
            <p className="text-[10px] font-bold text-stone-400 dark:text-stone-500 uppercase tracking-widest mt-0.5">
              Trạng thái chuyên cần hàng ngày
            </p>
          </div>
        </div>
      </CardHeader>
      <CardBody className="p-0 flex items-center justify-center min-h-[180px]">
        {getStatusDisplay()}
      </CardBody>
    </Card>
  );
});

export default ChildAttendanceTodayWidget;
