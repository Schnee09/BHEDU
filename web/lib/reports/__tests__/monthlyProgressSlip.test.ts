import { summarizeMonthlySlip, buildMonthlySlipZaloText } from '@/lib/reports/monthlyProgressSlip';

describe('monthlyProgressSlip', () => {
  it('computes attendance, grades, and excludes cancelled invoices from finance summary', () => {
    const summary = summarizeMonthlySlip({
      attendance: [
        { status: 'present' },
        { status: 'present' },
        { status: 'late' },
        { status: 'absent' },
      ],
      grades: [{ score: 8.5 }, { score: 9.5 }],
      invoices: [
        { status: 'paid', total_amount: 1400000, paid_amount: 1400000 },
        { status: 'pending', total_amount: 1000000, paid_amount: 0 },
        { status: 'cancelled', total_amount: 1000000, paid_amount: 0 },
      ],
      canViewFinance: true,
    });

    expect(summary.attendance).toEqual({
      total: 4,
      present: 2,
      late: 1,
      excused: 0,
      absent: 1,
      rate: 68.8,
      score: 6.9,
      standingLabel: 'Khá',
    });
    expect(summary.grades).toEqual({ count: 2, average: 9 });
    expect(summary.finance).toEqual({
      totalInvoiced: 2400000,
      totalPaid: 1400000,
      totalDebt: 1000000,
      unpaidCount: 1,
    });

    const zalo = buildMonthlySlipZaloText({
      studentName: 'Nguyễn Minh Anh',
      studentCode: 'HS20260124',
      month: '2026-12',
      classNames: ['9T1', '9E2'],
      summary,
    });
    expect(zalo).toContain('PHIẾU LIÊN LẠC THÁNG 12/2026');
    expect(zalo).toContain('9T1, 9E2');
    expect(zalo).toContain('1.000.000 đ');
  });

  it('omits finance section when viewer cannot view finance', () => {
    const summary = summarizeMonthlySlip({
      attendance: [],
      grades: [],
      invoices: [{ status: 'pending', total_amount: 1000000, paid_amount: 0 }],
      canViewFinance: false,
    });

    expect(summary.finance).toBeNull();
  });
});
