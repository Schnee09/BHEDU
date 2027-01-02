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
  type ClassRevenueRow,
  type ClassRevenueSummary,
  type TeacherRevenueRow,
} from '@/lib/finance/classRevenueReport';

interface RpcClassSummaryRow {
  class_id: string | null;
  invoice_count: number | string;
  paid_count: number | string;
  total_invoiced: number | string;
  total_paid: number | string;
  total_debt: number | string;
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  return Boolean(
    error &&
    (error.code === 'PGRST202' ||
      error.code === '42883' ||
      error.message?.includes('schema cache') ||
      error.message?.includes('does not exist'))
  );
}

function calcRate(paid: number, invoiced: number): number {
  if (invoiced <= 0) return 0;
  return Math.round((paid / invoiced) * 1000) / 10;
}

function buildSummaryFromRpcRows(
  classes: Array<{ id: string; name: string; teacher_id: string | null; teacher_name: string }>,
  rows: RpcClassSummaryRow[]
): ClassRevenueSummary {
  const classLookup = new Map(classes.map((c) => [c.id, c]));
  const byClass: ClassRevenueRow[] = rows
    .filter((r) => Number(r.invoice_count || 0) > 0)
    .map((r) => {
      const key = r.class_id || 'unassigned';
      const cls = classLookup.get(key);
      const invoiceCount = Number(r.invoice_count || 0);
      const paidCount = Number(r.paid_count || 0);
      const totalInvoiced = Number(r.total_invoiced || 0);
      const totalPaid = Number(r.total_paid || 0);
      const totalDebt = Number(r.total_debt || 0);
      return {
        classId: key,
        className: cls?.name || (key === 'unassigned' ? 'Chưa gắn lớp' : key),
        teacherId: cls?.teacher_id || 'unassigned',
        teacherName: cls?.teacher_name || 'Chưa phân công',
        invoiceCount,
        paidCount,
        unpaidCount: Math.max(0, invoiceCount - paidCount),
        totalInvoiced,
        totalPaid,
        totalDebt,
        collectionRate: calcRate(totalPaid, totalInvoiced),
      };
    })
    .sort((a, b) => b.totalDebt - a.totalDebt || a.className.localeCompare(b.className, 'vi'));

  const teacherMap = new Map<string, TeacherRevenueRow>();
  for (const clsRow of byClass) {
    let tRow = teacherMap.get(clsRow.teacherId);
    if (!tRow) {
      tRow = {
        teacherId: clsRow.teacherId,
        teacherName: clsRow.teacherName,
        classCount: 0,
        invoiceCount: 0,
        paidCount: 0,
        unpaidCount: 0,
        totalInvoiced: 0,
        totalPaid: 0,
        totalDebt: 0,
        collectionRate: 0,
      };
      teacherMap.set(clsRow.teacherId, tRow);
    }
    tRow.classCount += 1;
    tRow.invoiceCount += clsRow.invoiceCount;
    tRow.paidCount += clsRow.paidCount;
    tRow.unpaidCount += clsRow.unpaidCount;
    tRow.totalInvoiced += clsRow.totalInvoiced;
    tRow.totalPaid += clsRow.totalPaid;
    tRow.totalDebt += clsRow.totalDebt;
  }

  const byTeacher = Array.from(teacherMap.values())
    .map((row) => ({
      ...row,
      collectionRate: calcRate(row.totalPaid, row.totalInvoiced),
    }))
    .sort(
      (a, b) =>
        b.totalInvoiced - a.totalInvoiced || a.teacherName.localeCompare(b.teacherName, 'vi')
    );

  const totals = byClass.reduce(
    (acc, row) => ({
      invoiceCount: acc.invoiceCount + row.invoiceCount,
      paidCount: acc.paidCount + row.paidCount,
      unpaidCount: acc.unpaidCount + row.unpaidCount,
      totalInvoiced: acc.totalInvoiced + row.totalInvoiced,
      totalPaid: acc.totalPaid + row.totalPaid,
      totalDebt: acc.totalDebt + row.totalDebt,
      collectionRate: 0,
    }),
    {
      invoiceCount: 0,
      paidCount: 0,
      unpaidCount: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      totalDebt: 0,
      collectionRate: 0,
    }
  );
  totals.collectionRate = calcRate(totals.totalPaid, totals.totalInvoiced);

  return { byClass, byTeacher, totals };
}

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

  const [classes, rpcResult] = await Promise.all([
    fetchAllPages<{ id: string; name: string; teacher_id: string | null }>(async (from, to) =>
      supabase.from('classes').select('id, name, teacher_id').order('name').range(from, to)
    ),
    typeof (supabase as any).rpc === 'function'
      ? supabase.rpc('finance_class_revenue_summary', {
          p_academic_year_id: academicYearId,
          p_month_start: monthPeriod?.start ?? null,
          p_month_end: monthPeriod?.end ?? null,
        })
      : Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'missing rpc' } }),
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

  let summary: ClassRevenueSummary;
  if (!rpcResult.error && Array.isArray(rpcResult.data)) {
    summary = buildSummaryFromRpcRows(enrichedClasses, rpcResult.data as RpcClassSummaryRow[]);
  } else {
    if (rpcResult.error && !isMissingRpcError(rpcResult.error)) {
      throw new Error(`Failed to fetch class revenue summary: ${rpcResult.error.message}`);
    }
    const invoices = await fetchAllPages<ClassRevenueInputInvoice>(async (from, to) => {
      let query = supabase
        .from('invoices')
        .select('id, class_id, total_amount, paid_amount, status')
        .eq('academic_year_id', academicYearId)
        .neq('status', 'cancelled');

      if (monthPeriod) {
        query = query.gte('issue_date', monthPeriod.start).lte('issue_date', monthPeriod.end);
      }

      return query.order('id').range(from, to);
    });
    summary = aggregateClassAndTeacherRevenue({
      classes: enrichedClasses,
      invoices,
    });
  }

  return apiSuccess({
    ...summary,
    month: monthParam || null,
  });
});
