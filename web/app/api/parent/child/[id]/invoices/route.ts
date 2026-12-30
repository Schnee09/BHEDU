import { NextResponse } from 'next/server';
import { apiSuccess, createGetHandler, ValidationError } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/schemas';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/**
 * Parent Child Invoices API
 * GET /api/parent/child/[id]/invoices
 *
 * Returns non-cancelled tuition invoices and center bank info for an approved linked child only.
 */
export const GET = createGetHandler(
  {
    allowedRoles: ['parent'],
    permission: ['parent.view_students', 'classes.view', 'grades.view', 'attendance.view'],
  },
  async ({ params, user }) => {
    const { id: childId } = params as { id: string };
    if (!uuidSchema.safeParse(childId).success) {
      throw new ValidationError('Mã học sinh không hợp lệ');
    }

    const supabase = createServiceClient();

    // 1. Verify parent-student relationship is approved and permitted to view finance
    const { data: link, error: linkError } = await supabase
      .from('parent_student_links')
      .select('id, can_view_finance')
      .eq('parent_id', user.id)
      .eq('student_id', childId)
      .eq('status', 'approved')
      .maybeSingle();

    if (linkError) {
      logger.error('Failed to verify parent link for child invoices', {
        error: linkError,
        parentId: user.id,
        studentId: childId,
      });
      return NextResponse.json(
        { error: 'Không thể xác minh quyền truy cập học sinh' },
        { status: 500 }
      );
    }

    if (!link) {
      return NextResponse.json({ error: 'Không có quyền truy cập học sinh này' }, { status: 403 });
    }
    if ((link as { can_view_finance?: boolean }).can_view_finance === false) {
      return NextResponse.json(
        { error: 'Phụ huynh không có quyền xem thông tin học phí của học sinh này' },
        { status: 403 }
      );
    }

    // 2. Fetch child profile, non-cancelled invoices, and public bank settings in parallel
    const [studentRes, invoicesRes, bankSettingsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, student_code')
        .eq('id', childId)
        .maybeSingle(),
      supabase
        .from('invoices')
        .select(
          `
          id,
          invoice_number,
          issue_date,
          due_date,
          total_amount,
          paid_amount,
          status,
          notes,
          invoice_items (
            id,
            description,
            total_price
          )
        `
        )
        .eq('student_id', childId)
        .neq('status', 'cancelled')
        .neq('status', 'draft')
        .order('issue_date', { ascending: false })
        .limit(100),
      supabase
        .from('school_settings')
        .select('key, value')
        .in('key', ['bank_name', 'bank_branch', 'bank_account_number', 'bank_account_holder']),
    ]);

    if (invoicesRes.error) {
      logger.error('Failed to load parent child invoices', {
        error: invoicesRes.error,
        parentId: user.id,
        studentId: childId,
      });
      return NextResponse.json(
        { error: 'Không thể tải danh sách hóa đơn học phí' },
        { status: 500 }
      );
    }

    const invoices = (invoicesRes.data || []).map((inv: any) => ({
      id: inv.id,
      invoice_number: inv.invoice_number,
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      total_amount: Number(inv.total_amount || 0),
      paid_amount: Number(inv.paid_amount || 0),
      status: inv.status,
      notes: inv.notes || null,
      items: Array.isArray(inv.invoice_items)
        ? inv.invoice_items.map((item: any) => ({
            id: item.id,
            description: item.description,
            amount: Number(item.total_price ?? item.amount ?? 0),
          }))
        : [],
    }));

    const totalInvoiced = invoices.reduce((sum, inv) => sum + inv.total_amount, 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + inv.paid_amount, 0);
    const totalDebt = invoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.total_amount - inv.paid_amount),
      0
    );
    const openCount = invoices.filter(
      (inv) => inv.status !== 'paid' && inv.total_amount - inv.paid_amount > 0
    ).length;

    const settingsMap = new Map<string, string>();
    for (const row of bankSettingsRes.data || []) {
      const val = typeof row.value === 'string' ? row.value.trim() : '';
      if (val) settingsMap.set(row.key, val);
    }

    return apiSuccess({
      student: studentRes.data || { id: childId, full_name: 'Học sinh', student_code: null },
      invoices,
      summary: {
        totalInvoiced,
        totalPaid,
        totalDebt,
        openCount,
      },
      bankInfo: {
        bankName: settingsMap.get('bank_name') || '',
        bankBranch: settingsMap.get('bank_branch') || '',
        accountNumber: settingsMap.get('bank_account_number') || '',
        accountHolder: settingsMap.get('bank_account_holder') || '',
      },
    });
  }
);
