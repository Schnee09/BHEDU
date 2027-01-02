import {
  buildTuitionLedger,
  buildTuitionLedgerCsv,
  type TuitionLedgerPaymentInput,
} from '@/lib/finance/tuitionLedger';

describe('tuitionLedger', () => {
  it('includes completed payments with Vietnamese label and splits cash vs bank net totals', () => {
    const payments: TuitionLedgerPaymentInput[] = [
      {
        id: 'pay-cash',
        receipt_number: 'BH-PT-2027-000001',
        amount: 400000,
        refunded_amount: 0,
        payment_date: '2027-01-02',
        status: 'completed',
        student: { id: 'stu-1', full_name: 'Nguyễn Văn A', student_code: 'HS001' },
        payment_method: { id: 'pm-cash', name: 'Tiền mặt', type: 'cash' },
        invoice: { id: 'inv-1', invoice_number: 'BH-HD-2027-000001' },
      },
      {
        id: 'pay-bank',
        receipt_number: 'BH-PT-2027-000002',
        amount: 600000,
        refunded_amount: 200000,
        payment_date: '2027-01-02',
        status: 'completed',
        student: { id: 'stu-1', full_name: 'Nguyễn Văn A', student_code: 'HS001' },
        payment_method: { id: 'pm-bank', name: 'Chuyển khoản', type: 'bank_transfer' },
        invoice: { id: 'inv-1', invoice_number: 'BH-HD-2027-000001' },
      },
    ];

    const ledger = buildTuitionLedger(payments);

    expect(ledger.rows).toHaveLength(2);
    expect(ledger.rows[0]?.statusLabel).toBe('Đã thu');
    expect(ledger.rows[1]?.statusLabel).toBe('Đã thu');
    expect(ledger.summary).toMatchObject({
      count: 2,
      grossTotal: 1000000,
      refundedTotal: 200000,
      netTotal: 800000,
      cashCount: 1,
      cashGross: 400000,
      cashNet: 400000,
      bankCount: 1,
      bankGross: 600000,
      bankNet: 400000,
    });

    const csv = buildTuitionLedgerCsv(ledger, 'Tháng 2027-01');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('BH-PT-2027-000001');
    expect(csv).toContain('Đã thu');
    expect(csv).not.toContain(',completed,');
  });
});
