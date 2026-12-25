/**
 * Student Monthly Progress Slip API
 * GET /api/students/[id]/monthly-slip?month=YYYY-MM
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { resolveStudentDetailAccess } from '@/lib/auth/studentDetailAccess';
import { getCalendarMonthPeriod, getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { uuidSchema } from '@/lib/schemas';
import { summarizeMonthlySlip } from '@/lib/reports/monthlyProgressSlip';
import type { UserRole } from '@/lib/auth/core';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile || !auth.authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: studentId } = await context.params;
    if (!uuidSchema.safeParse(studentId).success) {
      return NextResponse.json({ error: 'Mã học sinh không hợp lệ' }, { status: 400 });
    }

    const rawMonth =
      request.nextUrl.searchParams.get('month')?.trim() || getCurrentDateOnly().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(rawMonth)) {
      return NextResponse.json({ error: 'Tháng phải có định dạng YYYY-MM' }, { status: 400 });
    }

    const period = getCalendarMonthPeriod(`${rawMonth}-01`);
    const supabase = createServiceClient();

    const access = await resolveStudentDetailAccess(
      supabase,
      { id: auth.profile.id, role: auth.profile.role as UserRole },
      studentId
    );
    if (!access.allowed) {
      return NextResponse.json(
        { error: 'Không có quyền xem phiếu liên lạc của học sinh này' },
        { status: 403 }
      );
    }

    const [studentRes, enrollRes, attendanceRes, gradesRes, invoicesRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, student_code, grade_level')
        .eq('id', studentId)
        .maybeSingle(),
      supabase
        .from('enrollments')
        .select('class_id, status, classes(id, name)')
        .eq('student_id', studentId)
        .eq('status', 'enrolled')
        .is('deleted_at', null),
      supabase
        .from('attendance')
        .select('id, date, status, remarks, classes(name)')
        .eq('student_id', studentId)
        .gte('date', period.start)
        .lte('date', period.end)
        .is('deleted_at', null)
        .order('date', { ascending: false }),
      supabase
        .from('grades')
        .select(
          'id, score, points_earned, component_type, graded_at, subjects(name), classes(name)'
        )
        .eq('student_id', studentId)
        .gte('graded_at', `${period.start}T00:00:00`)
        .lte('graded_at', `${period.end}T23:59:59`)
        .is('deleted_at', null)
        .order('graded_at', { ascending: false }),
      access.canViewFinance
        ? supabase
            .from('invoices')
            .select(
              'id, invoice_number, status, total_amount, paid_amount, due_date, classes(name)'
            )
            .eq('student_id', studentId)
            .neq('status', 'cancelled')
            .gte('issue_date', period.start)
            .lte('issue_date', period.end)
            .order('issue_date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (!studentRes.data) {
      return NextResponse.json({ error: 'Không tìm thấy học sinh' }, { status: 404 });
    }

    const classes = (enrollRes.data || [])
      .map((e: any) => (Array.isArray(e.classes) ? e.classes[0] : e.classes))
      .filter((c: any): c is { id: string; name: string } => Boolean(c?.name));

    const attendance = (attendanceRes.data || []).map((a: any) => ({
      id: a.id,
      date: a.date,
      status: a.status,
      remarks: a.remarks || null,
      className: (Array.isArray(a.classes) ? a.classes[0]?.name : a.classes?.name) || null,
    }));

    const grades = (gradesRes.data || []).map((g: any) => ({
      id: g.id,
      score: g.score ?? g.points_earned ?? null,
      componentType: g.component_type || null,
      gradedAt: g.graded_at || null,
      subjectName: (Array.isArray(g.subjects) ? g.subjects[0]?.name : g.subjects?.name) || null,
      className: (Array.isArray(g.classes) ? g.classes[0]?.name : g.classes?.name) || null,
    }));

    const invoices = access.canViewFinance
      ? (invoicesRes.data || []).map((inv: any) => ({
          id: inv.id,
          invoiceNumber: inv.invoice_number,
          status: inv.status,
          totalAmount: Number(inv.total_amount || 0),
          paidAmount: Number(inv.paid_amount || 0),
          dueDate: inv.due_date,
          className:
            (Array.isArray(inv.classes) ? inv.classes[0]?.name : inv.classes?.name) || null,
        }))
      : [];

    const summary = summarizeMonthlySlip({
      attendance,
      grades: gradesRes.data || [],
      invoices: invoicesRes.data || [],
      canViewFinance: access.canViewFinance,
    });

    return NextResponse.json({
      success: true,
      data: {
        student: studentRes.data,
        month: rawMonth,
        classes,
        attendance,
        grades,
        invoices: access.canViewFinance ? invoices : null,
        canViewFinance: access.canViewFinance,
        summary,
      },
    });
  } catch (err) {
    console.error('Error in GET /api/students/[id]/monthly-slip:', err);
    return NextResponse.json({ error: 'Không thể tải phiếu liên lạc tháng' }, { status: 500 });
  }
}
