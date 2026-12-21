import {
  normalizeBillingPeriod,
  normalizeClassCode,
  reconcileTongHopInvoices,
} from '../reconcileTongHop';

describe('reconcileTongHop helpers', () => {
  it('normalizes class codes and billing periods', () => {
    expect(normalizeClassCode('9T1 — T2-4-6 17h-18h30 — Cô Dung')).toBe('9T1');
    expect(normalizeClassCode(' 12l1 ')).toBe('12L1');
    expect(normalizeBillingPeriod('2026-12')).toBe('2026-12-01');
    expect(normalizeBillingPeriod('2026-11-01T00:00:00Z')).toBe('2026-11-01');
  });

  it('reports zero mismatches when workbook and DB match across classes and months', () => {
    const wb = [
      {
        classCode: '9T1',
        billingPeriod: '2026-11-01',
        totalAmount: 1_400_000,
        paidAmount: 1_400_000,
      },
      {
        classCode: '9E2',
        billingPeriod: '2026-12-01',
        totalAmount: 1_000_000,
        paidAmount: 500_000,
      },
    ];
    const db = [
      {
        classCode: '9T1 — Cô Dung',
        billingPeriod: '2026-11-01',
        totalAmount: 1_400_000,
        paidAmount: 1_400_000,
        status: 'paid',
        studentKey: 'HS1',
      },
      {
        classCode: '9E2 — Cô Như',
        billingPeriod: '2026-12-01',
        totalAmount: 1_000_000,
        paidAmount: 500_000,
        status: 'partial',
        studentKey: 'HS1',
      },
      {
        classCode: '9E2 — Cô Như',
        billingPeriod: '2026-12-01',
        totalAmount: 999_000,
        paidAmount: 0,
        status: 'cancelled',
        studentKey: 'HS1',
      },
    ];

    const report = reconcileTongHopInvoices(wb, db);

    expect(report.pairCount).toBe(2);
    expect(report.mismatches).toEqual([]);
    expect(report.duplicateDbKeys).toEqual([]);
    expect(report.totals.diffDebt).toBe(0);
    expect(report.totals.db.openCount).toBe(1);
    expect(report.totals.db.debt).toBe(500_000);
  });

  it('supports filtering by classCodes and month', () => {
    const wb = [
      {
        classCode: '9T1',
        billingPeriod: '2026-11-01',
        totalAmount: 1_400_000,
        paidAmount: 1_400_000,
      },
      {
        classCode: '9T1',
        billingPeriod: '2026-12-01',
        totalAmount: 1_400_000,
        paidAmount: 700_000,
      },
      { classCode: '12L1', billingPeriod: '2026-12-01', totalAmount: 1_000_000, paidAmount: 0 },
    ];
    const db = [
      {
        classCode: '9T1 — Cô Dung',
        billingPeriod: '2026-11-01',
        totalAmount: 1_400_000,
        paidAmount: 1_400_000,
      },
      {
        classCode: '9T1 — Cô Dung',
        billingPeriod: '2026-12-01',
        totalAmount: 1_400_000,
        paidAmount: 700_000,
      },
      {
        classCode: '12L1 — Cô Nguyệt',
        billingPeriod: '2026-12-01',
        totalAmount: 1_000_000,
        paidAmount: 1_000_000,
      },
    ];

    const report = reconcileTongHopInvoices(wb, db, { classCodes: ['9t1'], month: '2026-12' });

    expect(report.pairCount).toBe(1);
    expect(report.mismatches).toEqual([]);
    expect(report.totals.db.billed).toBe(1_400_000);
    expect(report.totals.db.debt).toBe(700_000);
  });

  it('detects amount mismatches and duplicate DB student-class-month invoices', () => {
    const wb = [
      {
        classCode: '9T1',
        billingPeriod: '2026-12-01',
        totalAmount: 1_400_000,
        paidAmount: 700_000,
      },
    ];
    const db = [
      {
        classCode: '9T1 — Cô Dung',
        billingPeriod: '2026-12-01',
        totalAmount: 1_400_000,
        paidAmount: 1_400_000,
        studentKey: 'HS20260124',
      },
      {
        classCode: '9T1 — Cô Dung',
        billingPeriod: '2026-12-01',
        totalAmount: 1_000_000,
        paidAmount: 0,
        studentKey: 'HS20260124',
      },
    ];

    const report = reconcileTongHopInvoices(wb, db);

    expect(report.mismatches).toHaveLength(1);
    expect(report.mismatches[0]).toMatchObject({
      classCode: '9T1',
      billingPeriod: '2026-12-01',
      wbCount: 1,
      dbCount: 2,
      wbDebt: 700_000,
      dbDebt: 1_000_000,
      diffDebt: 300_000,
    });
    expect(report.duplicateDbKeys).toEqual(['HS20260124|9T1|2026-12-01']);
  });
});
