import { buildZaloTuitionMessage } from '@/lib/finance/tuitionNotice';

describe('buildZaloTuitionMessage', () => {
  const baseInvoice = {
    invoice_number: 'INV-202612-001',
    due_date: '2026-12-15',
    total_amount: 1400000,
    paid_amount: 400000,
    status: 'partial',
    student: {
      id: 'stu-1',
      full_name: 'Nguyễn Minh Anh',
      student_code: 'HS20260124',
    },
  };

  it('includes class name and bank transfer details when bank info is configured', () => {
    const msg = buildZaloTuitionMessage({
      invoice: baseInvoice,
      className: '9T1',
      bankInfo: {
        bankName: 'Vietcombank',
        accountNumber: '0123456789',
        accountHolder: 'TRUNG TAM BUI HOANG',
      },
      origin: 'https://bhedu.vercel.app',
    });

    expect(msg).toContain('Nguyễn Minh Anh (HS20260124)');
    expect(msg).toContain('- Lớp: 9T1');
    expect(msg).toContain('1.000.000 VNĐ');
    expect(msg).toContain('Ngân hàng: Vietcombank');
    expect(msg).toContain('Số tài khoản: 0123456789');
    expect(msg).toContain('Nội dung CK:');
    expect(msg).toContain('https://bhedu.vercel.app/dashboard/parent/finance');
  });

  it('omits transfer section when invoice is already paid or bank info is missing', () => {
    const msg = buildZaloTuitionMessage({
      invoice: { ...baseInvoice, paid_amount: 1400000, status: 'paid' },
      bankInfo: {
        bankName: 'Vietcombank',
        accountNumber: '0123456789',
        accountHolder: 'TRUNG TAM BUI HOANG',
      },
    });

    expect(msg).toContain('Đã thanh toán');
    expect(msg).not.toContain('Thông tin chuyển khoản');
  });
});
