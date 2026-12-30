/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { FinanceRepository } from '@/lib/repositories/FinanceRepository';
import { filterCronReminderInvoices } from '@/lib/finance/cronTuitionReminder';
import { calculateSubjectAverage } from '@/lib/grades/gpaCalculator';
import { buildMonthlySlipZaloText, summarizeMonthlySlip } from '@/lib/reports/monthlyProgressSlip';
import { TimetableRepository } from '@/lib/repositories/TimetableRepository';
import { GradeService } from '@/lib/services/gradeService';
import { GET as getParentInvoices } from '@/app/api/parent/child/[id]/invoices/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(async () => true),
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/cache/cache', () => ({
  invalidateCache: jest.fn().mockResolvedValue(undefined),
  invalidateCacheByTag: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

describe('Wave 3 business logic integrity', () => {
  it('excludes draft, cancelled, and refunded invoices and computes overdue dynamically', async () => {
    const query: any = {};
    for (const method of ['select', 'eq', 'order']) {
      query[method] = jest.fn().mockReturnValue(query);
    }
    query.range = jest.fn().mockResolvedValue({
      data: [
        { total_amount: 1000000, paid_amount: 0, status: 'pending', due_date: '2020-01-01' },
        { total_amount: 1000000, paid_amount: 500000, status: 'partial', due_date: '2099-01-01' },
        { total_amount: 1000000, paid_amount: 1000000, status: 'paid', due_date: '2020-01-01' },
        { total_amount: 500000, paid_amount: 0, status: 'draft', due_date: '2020-01-01' },
        { total_amount: 500000, paid_amount: 0, status: 'cancelled', due_date: '2020-01-01' },
        { total_amount: 500000, paid_amount: 0, status: 'refunded', due_date: '2020-01-01' },
      ],
      error: null,
    });
    const repo = new FinanceRepository({ from: jest.fn(() => query) } as any);

    const overview = await repo.getOverviewStats('ay-1');
    expect(overview.totalInvoicesCount).toBe(3);
    expect(overview.totalInvoiced).toBe(3000000);
    expect(overview.totalPaid).toBe(1500000);
    expect(overview.totalDebt).toBe(1500000);
    expect(overview.paidInvoicesCount).toBe(1);
    expect(overview.pendingInvoicesCount).toBe(1);
    expect(overview.overdueInvoicesCount).toBe(1);
  });

  it('rejects invoices whose item totals do not match total_amount and marks 0 VND paid', async () => {
    const repo = new FinanceRepository({ from: jest.fn() } as any);
    await expect(
      repo.createInvoiceWithItems(
        {
          student_id: 'stu-1',
          academic_year_id: 'ay-1',
          due_date: '2026-12-31',
          total_amount: 1000000,
        },
        [{ description: 'Học phí', quantity: 1, unit_price: 800000 }]
      )
    ).rejects.toThrow('Tổng tiền hóa đơn không khớp với tổng các khoản mục');

    const accountRow = {
      id: 'acc-1',
      student_id: 'stu-1',
      academic_year_id: 'ay-1',
      balance: 0,
      total_fees: 0,
      total_paid: 0,
      status: 'active',
    };
    const insertInvoice = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({ data: { id: 'inv-0', status: 'paid' }, error: null }),
      }),
    });
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'student_accounts') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  maybeSingle: jest.fn().mockResolvedValue({ data: accountRow, error: null }),
                }),
              }),
            }),
            update: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        if (table === 'invoices') return { insert: insertInvoice };
        return { insert: jest.fn().mockResolvedValue({ error: null }) };
      }),
    } as any;

    const repo2 = new FinanceRepository(supabase);
    await repo2.createInvoiceWithItems(
      {
        student_id: 'stu-1',
        academic_year_id: 'ay-1',
        due_date: '2026-12-31',
        total_amount: 0,
      },
      [{ description: 'Miễn 100%', quantity: 1, unit_price: 0 }]
    );
    expect(insertInvoice).toHaveBeenCalledWith(expect.objectContaining({ status: 'paid' }));
  });

  it('excludes draft and refunded invoices from cron reminders', () => {
    const filtered = filterCronReminderInvoices(
      [
        {
          id: '1',
          invoice_number: 'HD01',
          student_id: 'hs-1',
          total_amount: 500000,
          paid_amount: 0,
          due_date: '2026-12-20',
          status: 'draft',
        },
        {
          id: '2',
          invoice_number: 'HD02',
          student_id: 'hs-1',
          total_amount: 500000,
          paid_amount: 0,
          due_date: '2026-12-20',
          status: 'refunded',
        },
        {
          id: '3',
          invoice_number: 'HD03',
          student_id: 'hs-1',
          total_amount: 500000,
          paid_amount: 0,
          due_date: '2026-12-20',
          status: 'pending',
        },
      ],
      '2026-12-29',
      3
    );
    expect(filtered.map((i) => i.id)).toEqual(['3']);
  });

  it('enforces can_view_finance on GET /api/parent/child/[id]/invoices', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1', role: 'parent' },
      role: 'parent',
    } as any);
    const linkQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: 'link-1', can_view_finance: false },
        error: null,
      }),
    };
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => linkQuery),
    } as any);

    const response = await getParentInvoices(
      new NextRequest(
        'http://localhost/api/parent/child/11111111-1111-4111-8111-111111111111/invoices'
      ),
      { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) }
    );
    expect(response.status).toBe(403);
  });

  it('unifies midterm+final-only GPA to 50:50 while preserving legacy coefficients', () => {
    expect(
      calculateSubjectAverage({
        subjectId: 'math',
        subjectName: 'Toán',
        credits: 2,
        midtermScore: 8,
        finalScore: 6,
      })
    ).toBe(7);

    expect(
      calculateSubjectAverage({
        subjectId: 'math',
        subjectName: 'Toán',
        credits: 2,
        oralScore: 8,
        midtermScore: 6,
        finalScore: 10,
      })
    ).toBeCloseTo(8.33, 2);
  });

  it('returns null attendance rate for empty slip and excludes draft/refunded invoices', () => {
    const summary = summarizeMonthlySlip({
      attendance: [],
      grades: [],
      invoices: [
        { status: 'draft', total_amount: 500000, paid_amount: 0 },
        { status: 'refunded', total_amount: 500000, paid_amount: 0 },
      ],
      canViewFinance: true,
    });
    expect(summary.attendance.rate).toBeNull();
    expect(summary.finance).toEqual({
      totalInvoiced: 0,
      totalPaid: 0,
      totalDebt: 0,
      unpaidCount: 0,
    });
    const zalo = buildMonthlySlipZaloText({
      studentName: 'Học sinh A',
      month: '2026-12',
      classNames: [],
      summary,
    });
    expect(zalo).toContain('Chưa có dữ liệu điểm danh');
    expect(zalo).not.toContain('100%');
  });

  it('filters deleted_at IS NULL on both Room and Teacher conflict checks', async () => {
    const makeSlotQuery = () => {
      const q: any = {};
      for (const m of ['select', 'eq', 'gt', 'lt', 'or', 'neq', 'is']) {
        q[m] = jest.fn().mockReturnValue(q);
      }
      q.then = (resolve: (val: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve);
      return q;
    };
    const roomQuery = makeSlotQuery();
    const teacherQuery = makeSlotQuery();
    let slotCall = 0;

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'semesters') {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
          };
        }
        slotCall += 1;
        return slotCall === 1 ? roomQuery : teacherQuery;
      }),
    } as any;

    const repo = new TimetableRepository(supabase);
    await repo.checkConflicts({
      day_of_week: 1,
      start_time: '08:00',
      end_time: '09:30',
      room: 'P101',
      teacher_id: 'teacher-1',
    } as any);

    expect(roomQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(teacherQuery.is).toHaveBeenCalledWith('deleted_at', null);
  });

  it('populates points_earned, graded_at, and graded_by in GradeService.saveGrades', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'subjects') {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn().mockResolvedValue({ data: { id: 'sub-1' }, error: null }),
          };
        }
        if (table === 'classes') {
          return {
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            maybeSingle: jest
              .fn()
              .mockResolvedValue({ data: { academic_year_id: 'ay-1' }, error: null }),
          };
        }
        return { upsert };
      }),
    } as any;

    const service = new GradeService(supabase);
    await service.saveGrades({
      class_id: 'cls-1',
      subject_code: 'TOAN',
      semester: '1',
      gradedBy: 'teacher-1',
      students: [{ student_id: 'stu-1', grades: { midterm: 8.5, final: 9 } }],
    });

    expect(upsert).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          component_type: 'midterm',
          score: 8.5,
          points_earned: 8.5,
          graded_by: 'teacher-1',
          graded_at: expect.any(String),
        }),
        expect.objectContaining({
          component_type: 'final',
          score: 9,
          points_earned: 9,
          graded_by: 'teacher-1',
          graded_at: expect.any(String),
        }),
      ],
      expect.anything()
    );
  });
});
