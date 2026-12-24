/**
 * Admin Finance Class & Teacher Revenue Summary API
 * GET /api/admin/finance/class-summary?academic_year_id=<uuid>&month=YYYY-MM
 */

import { apiSuccess, createGetHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { createServiceClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { uuidSchema } from '@/lib/schemas';
import { getCalendarMonthPeriod, type DatePeriod } from '@/lib/enrollments/effectiveDates';
import {
  aggregateClassAndTeacherRevenue,
  type ClassRevenueInputInvoice,
} from '@/lib/finance/classRevenueReport';

export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const academicYearId = searchParams.get('academic_year_id');
  const monthParam = searchParams.get('month')?.trim() || '';

  if (!academicYearId || !uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }

  let monthPeriod: DatePeriod | null = null;
  if (monthParam) {
    if (!/^\d{4}-\d{2}$/.test(monthParam)) {
      throw new ValidationError('month must use YYYY-MM format');
    }
    try {
      monthPeriod = getCalendarMonthPeriod(`${monthParam}-01`);
    } catch (err) {
      throw new ValidationError(err instanceof Error ? err.message : 'Invalid month parameter');
    }
  }

  const supabase = createServiceClient();

  const [classes, invoices] = await Promise.all([
    fetchAllPages<{ id: string; name: string; teacher_id: string | null }>(async (from, to) =>
      supabase.from('classes').select('id, name, teacher_id').order('name').range(from, to)
    ),
    fetchAllPages<ClassRevenueInputInvoice>(async (from, to) => {
      let query = supabase
        .from('invoices')
        .select('id, class_id, total_amount, paid_amount, status')
        .eq('academic_year_id', academicYearId)
        .neq('status', 'cancelled');

      if (monthPeriod) {
        query = query.gte('issue_date', monthPeriod.start).lte('issue_date', monthPeriod.end);
      }

      return query.order('id').range(from, to);
    }),
  ]);

  const teacherIds = Array.from(
    new Set(classes.map((c) => c.teacher_id).filter((id): id is string => Boolean(id)))
  );
  const teacherMap = new Map<string, string>();

  if (teacherIds.length > 0) {
    const { data: teachers, error } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', teacherIds);
    if (!error && teachers) {
      for (const t of teachers) {
        teacherMap.set(t.id, t.full_name || 'Chưa đặt tên');
      }
    }
  }

  const enrichedClasses = classes.map((c) => ({
    id: c.id,
    name: c.name,
    teacher_id: c.teacher_id,
    teacher_name: c.teacher_id
      ? teacherMap.get(c.teacher_id) || 'Chưa phân công'
      : 'Chưa phân công',
  }));

  const summary = aggregateClassAndTeacherRevenue({
    classes: enrichedClasses,
    invoices,
  });

  return apiSuccess({
    ...summary,
    month: monthParam || null,
  });
});
