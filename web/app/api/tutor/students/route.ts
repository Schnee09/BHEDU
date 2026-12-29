import { apiSuccess, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

function getVietnamTodayDayOfWeek(): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
  }).format(new Date());
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  return map[weekday] ?? 0;
}

/**
 * GET /api/tutor/students
 * Returns the list of students assigned to the authenticated tutor,
 * aggregated from timetable_slots.
 */
export const GET = createGetHandler(
  {
    allowedRoles: ['tutor', 'admin', 'owner', 'super_admin', 'staff'],
    permission: 'tutoring.sessions.view',
  },
  async ({ user }) => {
    const supabase = createServiceClient();

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      const teacherId = profile?.id || user.id;
      const isGlobal = ['admin', 'owner', 'super_admin', 'staff'].includes(user.role);

      let query = supabase
        .from('timetable_slots')
        .select(
          `
        id,
        student_id,
        teacher_id,
        day_of_week,
        start_time,
        end_time,
        room,
        notes,
        subject:subjects (id, name),
        student:profiles!timetable_slots_student_id_fkey (
          id,
          first_name,
          last_name,
          full_name,
          email,
          phone,
          student_code
        )
      `
        )
        .is('deleted_at', null)
        .not('student_id', 'is', null);

      if (!isGlobal) {
        query = query.or(`teacher_id.eq.${teacherId},teacher_id.eq.${user.id}`);
      }

      const { data: slots, error } = await query;

      if (error) {
        logger.error('Tutor students DB error:', error);
        throw error;
      }

      const todayDow = getVietnamTodayDayOfWeek();
      const grouped = new Map<
        string,
        {
          student_id: string;
          first_name: string;
          last_name: string;
          full_name: string;
          email: string;
          phone: string | null;
          student_code: string | null;
          sessions_today: number;
          sessions_total: number;
          daysSet: Set<string>;
          slots: Array<{
            id: string;
            day_of_week: number;
            start_time: string;
            end_time: string;
            room: string | null;
            notes: string | null;
            subject_name: string | null;
          }>;
        }
      >();

      for (const raw of (slots || []) as Array<Record<string, any>>) {
        const studentObj = Array.isArray(raw.student) ? raw.student[0] : raw.student;
        const studentId = raw.student_id || studentObj?.id;
        if (!studentId) continue;

        const subjectObj = Array.isArray(raw.subject) ? raw.subject[0] : raw.subject;
        const existing = grouped.get(studentId) ?? {
          student_id: studentId,
          first_name: studentObj?.first_name || '',
          last_name: studentObj?.last_name || '',
          full_name:
            studentObj?.full_name ||
            `${studentObj?.last_name || ''} ${studentObj?.first_name || ''}`.trim() ||
            'Học sinh',
          email: studentObj?.email || '',
          phone: studentObj?.phone || null,
          student_code: studentObj?.student_code || null,
          sessions_today: 0,
          sessions_total: 0,
          daysSet: new Set<string>(),
          slots: [] as Array<{
            id: string;
            day_of_week: number;
            start_time: string;
            end_time: string;
            room: string | null;
            notes: string | null;
            subject_name: string | null;
          }>,
        };

        const dow = typeof raw.day_of_week === 'number' ? raw.day_of_week : -1;
        existing.sessions_total += 1;
        if (dow === todayDow) {
          existing.sessions_today += 1;
        }
        if (dow >= 0 && dow <= 6) {
          existing.daysSet.add(DAY_LABELS[dow]!);
        }
        existing.slots.push({
          id: raw.id,
          day_of_week: dow,
          start_time: raw.start_time || '',
          end_time: raw.end_time || '',
          room: raw.room || null,
          notes: raw.notes || null,
          subject_name: subjectObj?.name || null,
        });

        grouped.set(studentId, existing);
      }

      const aggregated = Array.from(grouped.values()).map(({ daysSet, ...rest }) => ({
        ...rest,
        days: DAY_LABELS.filter((d) => daysSet.has(d)),
      }));

      return apiSuccess(aggregated);
    } catch (error: any) {
      logger.error('Error in GET /api/tutor/students:', error);
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
  }
);
