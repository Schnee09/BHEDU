import {
  aggregateClassAndTeacherRevenue,
  buildClassRevenueCsv,
  buildTeacherRevenueCsv,
} from '@/lib/finance/classRevenueReport';

describe('classRevenueReport', () => {
  const classes = [
    { id: 'c1', name: '9T1', teacher_id: 't1', teacher_name: 'Cô Dung' },
    { id: 'c2', name: '9T2', teacher_id: 't1', teacher_name: 'Cô Dung' },
    { id: 'c3', name: '9E2', teacher_id: 't2', teacher_name: 'Cô Như' },
  ];

  const invoices = [
    { id: 'i1', class_id: 'c1', total_amount: 1400000, paid_amount: 1400000, status: 'paid' },
    { id: 'i2', class_id: 'c1', total_amount: 700000, paid_amount: 200000, status: 'partial' },
    { id: 'i3', class_id: 'c1', total_amount: 1400000, paid_amount: 0, status: 'cancelled' },
    { id: 'i4', class_id: 'c2', total_amount: 1000000, paid_amount: 1000000, status: 'paid' },
    { id: 'i5', class_id: 'c3', total_amount: 1000000, paid_amount: 0, status: 'pending' },
  ];

  it('excludes cancelled invoices and computes accurate class & teacher rollups', () => {
    const summary = aggregateClassAndTeacherRevenue({ classes, invoices });

    expect(summary.totals.invoiceCount).toBe(4);
    expect(summary.totals.totalInvoiced).toBe(4100000);
    expect(summary.totals.totalPaid).toBe(2600000);
    expect(summary.totals.totalDebt).toBe(1500000);

    const c1 = summary.byClass.find((r) => r.classId === 'c1');
    expect(c1).toMatchObject({
      className: '9T1',
      invoiceCount: 2,
      paidCount: 1,
      unpaidCount: 1,
      totalInvoiced: 2100000,
      totalPaid: 1600000,
      totalDebt: 500000,
    });

    const t1 = summary.byTeacher.find((r) => r.teacherId === 't1');
    expect(t1).toMatchObject({
      teacherName: 'Cô Dung',
      classCount: 2,
      invoiceCount: 3,
      totalInvoiced: 3100000,
      totalPaid: 2600000,
      totalDebt: 500000,
    });
  });

  it('exports UTF-8 BOM CSV with safe cell quoting', () => {
    const summary = aggregateClassAndTeacherRevenue({ classes, invoices });
    const classCsv = buildClassRevenueCsv(summary.byClass);
    const teacherCsv = buildTeacherRevenueCsv(summary.byTeacher);

    expect(classCsv.startsWith('\uFEFF')).toBe(true);
    expect(classCsv).toContain('"9T1"');
    expect(classCsv).toContain('"Cô Dung"');

    expect(teacherCsv.startsWith('\uFEFF')).toBe(true);
    expect(teacherCsv).toContain('"Cô Như"');
  });
});
