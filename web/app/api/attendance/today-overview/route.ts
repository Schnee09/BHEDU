/**
 * Today's Attendance Operations Overview API
 * GET /api/attendance/today-overview
 */

import { apiSuccess, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';

export const dynamic = 'force-dynamic';

/**
 * Convert ISO date (YYYY-MM-DD) to BH-EDU timetable day_of_week convention:
 * 0 = Monday .. 3 = Thursday .. 4 = Friday .. 6 = Sunday.
 */
export function isoDateToTimetableDayOfWeek(dateIso: string): number {
  const jsDay = new Date(`${dateIso}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

export const GET = createGetHandler({ permission: 'attendance.view' }, async ({ user }) => {
  const todayIso = getCurrentDateOnly();
  const isManagement = ['super_admin', 'owner', 'admin', 'staff'].includes(user.role);
  const isTeacher = user.role === 'teacher';

  if (!isManagement && !isTeacher) {
    return apiSuccess({
      date: todayIso,
      is_management: false,
      classes: [],
      scheduled_today_count: 0,
      marked_today_count: 0,
      unmarked_today_count: 0,
      absent_today: [],
    });
  }

  const supabase = createServiceClient();
  const dayOfWeek = isoDateToTimetableDayOfWeek(todayIso);

  let classesQuery = supabase
    .from('classes')
    .select('id, name, teacher_id, status')
    .is('deleted_at', null)
    .order('name');

  if (!isManagement) {
    classesQuery = classesQuery.eq('teacher_id', user.id);
  }

  const { data: classesRaw, error: classesError } = await classesQuery;
  if (classesError) {
    throw new Error(`Không thể tải danh sách lớp: ${classesError.message}`);
  }

  const activeClasses = (classesRaw || []).filter(
    (c: any) => !c.status || !['archived', 'cancelled', 'closed', 'completed'].includes(c.status)
  );
  const classIds = activeClasses.map((c: any) => c.id);

  if (classIds.length === 0) {
    return apiSuccess({
      date: todayIso,
      is_management: isManagement,
      classes: [],
      scheduled_today_count: 0,
      marked_today_count: 0,
      unmarked_today_count: 0,
      absent_today: [],
    });
  }

  const [slotsRes, enrollmentsRes, attendanceRes] = await Promise.all([
    supabase
      .from('timetable_slots')
      .select('class_id, start_time, end_time, room')
      .in('class_id', classIds)
      .eq('day_of_week', dayOfWeek)
      .is('deleted_at', null),
    supabase
      .from('enrollments')
      .select('class_id')
      .in('class_id', classIds)
      .lte('enrollment_date', todayIso)
      .or(`end_date.is.null,end_date.gte.${todayIso}`)
      .is('deleted_at', null),
    supabase
      .from('attendance')
      .select(
        'id, class_id, student_id, status, remarks, student:profiles!student_id(id, full_name, student_code), class:classes(id, name)'
      )
      .in('class_id', classIds)
      .eq('date', todayIso)
      .is('deleted_at', null),
  ]);

  const slotMap = new Map<string, { start_time?: string; end_time?: string; room?: string }>();
  for (const slot of slotsRes.data || []) {
    if (!slotMap.has(slot.class_id)) {
      slotMap.set(slot.class_id, {
        start_time: slot.start_time,
        end_time: slot.end_time,
        room: slot.room,
      });
    }
  }

  const enrolledCountByClass = new Map<string, number>();
  for (const e of enrollmentsRes.data || []) {
    enrolledCountByClass.set(e.class_id, (enrolledCountByClass.get(e.class_id) || 0) + 1);
  }

  const statsByClass = new Map<
    string,
    { marked: number; present: number; late: number; excused: number; absent: number }
  >();
  const absentOrLateRows: any[] = [];

  for (const rec of attendanceRes.data || []) {
    const stat = statsByClass.get(rec.class_id) || {
      marked: 0,
      present: 0,
      late: 0,
      excused: 0,
      absent: 0,
    };
    stat.marked += 1;
    if (rec.status === 'present') stat.present += 1;
    else if (rec.status === 'late') stat.late += 1;
    else if (rec.status === 'excused') stat.excused += 1;
    else if (rec.status === 'absent') stat.absent += 1;
    statsByClass.set(rec.class_id, stat);

    if (rec.status === 'absent' || rec.status === 'late') {
      absentOrLateRows.push(rec);
    }
  }

  // Fetch approved parent contact info for absent/late students (for receptionist follow-up calls)
  const parentByStudent = new Map<string, { full_name: string | null; phone: string | null }>();
  if (isManagement && absentOrLateRows.length > 0) {
    const studentIds = Array.from(new Set(absentOrLateRows.map((r) => r.student_id)));
    const { data: linksData } = await supabase
      .from('parent_student_links')
      .select('student_id, parent:profiles!parent_id(full_name, phone)')
      .in('student_id', studentIds)
      .eq('status', 'approved');

    for (const link of linksData || []) {
      const parentObj = Array.isArray((link as any).parent)
        ? (link as any).parent[0]
        : (link as any).parent;
      if (parentObj && !parentByStudent.has(link.student_id)) {
        parentByStudent.set(link.student_id, {
          full_name: parentObj.full_name || null,
          phone: parentObj.phone || null,
        });
      }
    }
  }

  const classes = activeClasses
    .map((cls: any) => {
      const slot = slotMap.get(cls.id);
      const stat = statsByClass.get(cls.id) || {
        marked: 0,
        present: 0,
        late: 0,
        excused: 0,
        absent: 0,
      };
      return {
        id: cls.id,
        name: cls.name,
        scheduled_today: Boolean(slot),
        start_time: slot?.start_time || null,
        end_time: slot?.end_time || null,
        room: slot?.room || null,
        enrolled_count: enrolledCountByClass.get(cls.id) || 0,
        marked_count: stat.marked,
        is_marked: stat.marked > 0,
        present_count: stat.present,
        late_count: stat.late,
        excused_count: stat.excused,
        absent_count: stat.absent,
      };
    })
    .sort((a, b) => {
      if (a.scheduled_today !== b.scheduled_today) return a.scheduled_today ? -1 : 1;
      if (a.is_marked !== b.is_marked) return a.is_marked ? 1 : -1;
      return a.name.localeCompare(b.name, 'vi');
    });

  const scheduledToday = classes.filter((c) => c.scheduled_today);
  const markedTodayCount = scheduledToday.filter((c) => c.is_marked).length;
  const unmarkedTodayCount = scheduledToday.length - markedTodayCount;

  const absent_today = absentOrLateRows.map((row: any) => {
    const stu = Array.isArray(row.student) ? row.student[0] : row.student;
    const cls = Array.isArray(row.class) ? row.class[0] : row.class;
    const parent = parentByStudent.get(row.student_id) || null;
    return {
      id: row.id,
      class_id: row.class_id,
      class_name: cls?.name || 'Lớp học',
      student_id: row.student_id,
      student_name: stu?.full_name || 'Học sinh',
      student_code: stu?.student_code || null,
      status: row.status,
      remarks: row.remarks || null,
      parent_name: parent?.full_name || null,
      parent_phone: parent?.phone || null,
    };
  });

  return apiSuccess({
    date: todayIso,
    is_management: isManagement,
    classes,
    scheduled_today_count: scheduledToday.length,
    marked_today_count: markedTodayCount,
    unmarked_today_count: unmarkedTodayCount,
    absent_today,
  });
});
