import React from 'react';
import { Icons } from '@/components/ui/Icons';
import { routes } from '@/lib/routes';
import { DashboardColor } from '../styles/color-variants';
import type { PermissionCode } from '@/lib/auth/core';

export interface QuickActionItem {
  href: string;
  icon: React.ReactNode;
  title: string;
  color: DashboardColor;
  permissions?: PermissionCode[];
  requireAllPermissions?: boolean;
}

export const adminQuickActions: QuickActionItem[] = [
  {
    href: routes.students.list(),
    icon: <Icons.Students />,
    title: 'Học sinh',
    color: 'orange',
    permissions: ['students.view'],
  },
  {
    href: routes.users.list(),
    icon: <Icons.Teachers />,
    title: 'Giáo viên',
    color: 'emerald',
    permissions: ['users.view'],
  },
  {
    href: routes.classes.list(),
    icon: <Icons.Classes />,
    title: 'Lớp học',
    color: 'green',
    permissions: ['classes.view'],
  },
  {
    href: '/dashboard/settings',
    icon: <Icons.Settings />,
    title: 'Cài đặt',
    color: 'slate',
    permissions: ['system.settings'],
  },
];

export const teacherQuickActions: QuickActionItem[] = [
  {
    href: routes.teacher.classes(),
    icon: <Icons.Classes />,
    title: 'Lớp dạy',
    color: 'blue',
    permissions: ['attendance.mark', 'grades.entry', 'classes.manage'],
  },
  {
    href: routes.grades?.list?.() || '/dashboard/grades',
    icon: <Icons.Grades />,
    title: 'Nhập điểm',
    color: 'emerald',
    permissions: ['grades.entry'],
  },
  {
    href: routes.attendance.mark(),
    icon: <Icons.Attendance />,
    title: 'Điểm danh',
    color: 'orange',
    permissions: ['attendance.mark'],
  },
  {
    href: routes.timetable.mySchedule(),
    icon: <Icons.Calendar />,
    title: 'Lịch dạy',
    color: 'amber',
    permissions: ['timetable.view'],
  },
];

export const studentQuickActions: QuickActionItem[] = [
  {
    href: routes.grades.transcripts(),
    icon: <Icons.Grades />,
    title: 'Kết quả học tập',
    color: 'emerald',
    permissions: ['reports.view', 'classes.view', 'grades.view'],
    requireAllPermissions: true,
  },
  {
    href: routes.attendance.history(),
    icon: <Icons.Attendance />,
    title: 'Điểm danh',
    color: 'orange',
    permissions: ['attendance.view'],
  },
  {
    href: routes.timetable.mySchedule(),
    icon: <Icons.Calendar />,
    title: 'Thời khóa biểu',
    color: 'blue',
    permissions: ['timetable.view'],
  },
  {
    href: routes.profile(),
    icon: <Icons.Users />,
    title: 'Hồ sơ',
    color: 'slate',
  },
];

export const tutorQuickActions: QuickActionItem[] = [
  {
    href: routes.tutor.students(),
    icon: <Icons.Students />,
    title: 'Học sinh kèm',
    color: 'blue',
    permissions: ['tutoring.sessions.view', 'timetable.view'],
  },
  {
    href: routes.timetable.mySchedule(),
    icon: <Icons.Calendar />,
    title: 'Lịch kèm',
    color: 'amber',
    permissions: ['timetable.view'],
  },
  {
    href: routes.grades.list(),
    icon: <Icons.Grades />,
    title: 'Kết quả',
    color: 'emerald',
    permissions: ['grades.view'],
  },
  {
    href: routes.profile(),
    icon: <Icons.Users />,
    title: 'Hồ sơ',
    color: 'slate',
  },
];
