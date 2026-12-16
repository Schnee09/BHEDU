import { FinanceRepository } from '../FinanceRepository';

describe('FinanceRepository atomic operations', () => {
  it('creates a class-scoped monthly invoice through the transaction RPC', async () => {
    const invoice = { id: 'invoice-1', class_id: 'class-1', billing_period: '2026-10-01' };
    const rpc = jest.fn().mockResolvedValue({ data: invoice, error: null });
    const repository = new FinanceRepository({ rpc } as any);

    const result = await repository.createMonthlyTuitionInvoice({
      student_id: 'student-1',
      class_id: 'class-1',
      academic_year_id: 'year-1',
      billing_period: '2026-10-01',
      due_date: '2026-10-15',
      gross_amount: 1_200_000,
    });

    expect(result).toBe(invoice);
    expect(rpc).toHaveBeenCalledWith('create_monthly_tuition_invoice', {
      p_student_id: 'student-1',
      p_class_id: 'class-1',
      p_academic_year_id: 'year-1',
      p_billing_period: '2026-10-01',
      p_due_date: '2026-10-15',
      p_gross_amount: 1_200_000,
      p_discount_amount: null,
      p_description: null,
      p_notes: null,
    });
  });

  it('lets the transaction RPC resolve the effective tuition rate when no override is supplied', async () => {
    const invoice = { id: 'invoice-2', class_id: 'class-1', billing_period: '2026-10-01' };
    const rpc = jest.fn().mockResolvedValue({ data: invoice, error: null });
    const repository = new FinanceRepository({ rpc } as any);

    await repository.createMonthlyTuitionInvoice({
      student_id: 'student-1',
      class_id: 'class-1',
      academic_year_id: 'year-1',
      billing_period: '2026-10-01',
      due_date: '2026-10-15',
    });

    expect(rpc).toHaveBeenCalledWith('create_monthly_tuition_invoice', {
      p_student_id: 'student-1',
      p_class_id: 'class-1',
      p_academic_year_id: 'year-1',
      p_billing_period: '2026-10-01',
      p_due_date: '2026-10-15',
      p_gross_amount: null,
      p_discount_amount: null,
      p_description: null,
      p_notes: null,
    });
  });

  it('records a payment through the transaction RPC and accepts row arrays', async () => {
    const payment = { id: 'payment-1', receipt_number: 'BH-PT-2026-000001' };
    const rpc = jest.fn().mockResolvedValue({ data: [payment], error: null });
    const repository = new FinanceRepository({ rpc } as any);

    const result = await repository.recordInvoicePayment({
      student_id: 'student-1',
      invoice_id: 'invoice-1',
      amount: 500_000,
      payment_method_id: 'method-1',
      idempotency_key: 'idem-inv-1',
    });

    expect(result).toBe(payment);
    expect(rpc).toHaveBeenCalledWith('record_invoice_payment_atomic', {
      p_invoice_id: 'invoice-1',
      p_amount: 500_000,
      p_payment_method_id: 'method-1',
      p_reference_number: null,
      p_payment_date: null,
      p_received_by: null,
      p_notes: null,
      p_student_id: 'student-1',
      p_idempotency_key: 'idem-inv-1',
    });
  });

  it('records one student payment with multiple class invoice allocations and idempotency key', async () => {
    const payment = { id: 'payment-2', amount: 900_000, status: 'completed' };
    const rpc = jest.fn().mockResolvedValue({ data: payment, error: null });
    const repository = new FinanceRepository({ rpc } as any);

    const result = await repository.receiveStudentPayment({
      student_id: 'student-1',
      amount: 900_000,
      payment_method_id: 'method-1',
      idempotency_key: 'idem-pay-1',
      allocations: [
        { invoice_id: 'invoice-class-a', amount: 500_000 },
        { invoice_id: 'invoice-class-b', amount: 300_000 },
      ],
    });

    expect(result).toBe(payment);
    expect(rpc).toHaveBeenCalledWith('record_student_payment_atomic', {
      p_student_id: 'student-1',
      p_amount: 900_000,
      p_payment_method_id: 'method-1',
      p_allocations: [
        { invoice_id: 'invoice-class-a', amount: 500_000 },
        { invoice_id: 'invoice-class-b', amount: 300_000 },
      ],
      p_reference_number: null,
      p_payment_date: null,
      p_received_by: null,
      p_notes: null,
      p_idempotency_key: 'idem-pay-1',
    });
  });

  it('allocates an existing payment without creating another receipt', async () => {
    const payment = { id: 'payment-2', status: 'completed' };
    const rpc = jest.fn().mockResolvedValue({ data: payment, error: null });
    const repository = new FinanceRepository({ rpc } as any);
    const allocations = [{ invoice_id: 'invoice-3', amount: 100_000 }];

    await expect(
      repository.allocateStudentPayment('payment-2', allocations, 'idem-alloc-1')
    ).resolves.toBe(payment);
    expect(rpc).toHaveBeenCalledWith('allocate_student_payment_atomic', {
      p_payment_id: 'payment-2',
      p_allocations: allocations,
      p_idempotency_key: 'idem-alloc-1',
    });
  });

  it('rejects over-allocated, duplicate, or invalid-precision student payments before calling RPC', async () => {
    const rpc = jest.fn();
    const repository = new FinanceRepository({ rpc } as any);

    await expect(
      repository.receiveStudentPayment({
        student_id: 'student-1',
        amount: 500_000,
        payment_method_id: 'method-1',
        allocations: [
          { invoice_id: 'invoice-1', amount: 300_000 },
          { invoice_id: 'invoice-2', amount: 250_000 },
        ],
      })
    ).rejects.toThrow('Allocated amount cannot exceed payment amount');

    await expect(
      repository.receiveStudentPayment({
        student_id: 'student-1',
        amount: 500_000,
        payment_method_id: 'method-1',
        allocations: [
          { invoice_id: 'invoice-1', amount: 200_000 },
          { invoice_id: 'invoice-1', amount: 200_000 },
        ],
      })
    ).rejects.toThrow('Duplicate invoice allocation');

    await expect(
      repository.receiveStudentPayment({
        student_id: 'student-1',
        amount: 100.005,
        payment_method_id: 'method-1',
      })
    ).rejects.toThrow('Payment amount must be positive with at most 2 decimal places');

    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps RPC business validation and conflict errors to typed errors', async () => {
    const validationRpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'Payment and invoice must belong to the same student' },
    });
    const conflictRpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate key value violates unique constraint' },
    });

    await expect(
      new FinanceRepository({ rpc: validationRpc } as any).allocateStudentPayment('payment-1', [
        { invoice_id: 'other-student-invoice', amount: 100_000 },
      ])
    ).rejects.toMatchObject({
      name: 'ValidationError',
      statusCode: 400,
      message: 'Payment and invoice must belong to the same student',
    });

    await expect(
      new FinanceRepository({ rpc: conflictRpc } as any).refundPayment({
        payment_id: 'payment-1',
        amount: 100_000,
        reason: 'Thu nhầm lớp',
        refunded_by: 'staff-1',
        idempotency_key: 'idem-refund-1',
      })
    ).rejects.toMatchObject({
      name: 'ConflictError',
      statusCode: 409,
    });
  });

  it('refunds a payment atomically with an idempotency key', async () => {
    const refund = { id: 'refund-1', refund_number: 'BH-HT-2026-000001', amount: 200_000 };
    const rpc = jest.fn().mockResolvedValue({ data: refund, error: null });
    const repository = new FinanceRepository({ rpc } as any);

    const result = await repository.refundPayment({
      payment_id: 'payment-1',
      amount: 200_000,
      reason: '  Hoàn tiền chuyển nhầm  ',
      refunded_by: 'staff-1',
      idempotency_key: 'idem-refund-2',
    });

    expect(result).toBe(refund);
    expect(rpc).toHaveBeenCalledWith('refund_payment_atomic', {
      p_payment_id: 'payment-1',
      p_amount: 200_000,
      p_reason: 'Hoàn tiền chuyển nhầm',
      p_refunded_by: 'staff-1',
      p_idempotency_key: 'idem-refund-2',
    });
  });
});

function createInvoiceQuery() {
  const query: Record<string, jest.Mock> = {};
  for (const method of ['select', 'eq', 'gte', 'lt', 'or', 'order']) {
    query[method] = jest.fn().mockReturnValue(query);
  }
  query.range = jest.fn().mockResolvedValue({ data: [], error: null, count: 0 });
  return query;
}

describe('FinanceRepository invoice filters', () => {
  it('filters invoices by their class instead of the student current enrollments', async () => {
    const invoiceQuery = createInvoiceQuery();
    const supabase = { from: jest.fn().mockReturnValue(invoiceQuery) };

    await new FinanceRepository(supabase as never).findInvoices({ classId: 'class-1' });

    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(supabase.from).toHaveBeenCalledWith('invoices');
    expect(invoiceQuery.eq).toHaveBeenCalledWith('class_id', 'class-1');
  });

  it('filters the complete calendar month even when the UI sends its first day', async () => {
    const invoiceQuery = createInvoiceQuery();
    const supabase = { from: jest.fn().mockReturnValue(invoiceQuery) };

    await new FinanceRepository(supabase as never).findInvoices({ month: '2026-12-01' });

    expect(invoiceQuery.gte).toHaveBeenCalledWith('issue_date', '2026-12-01');
    expect(invoiceQuery.lt).toHaveBeenCalledWith('issue_date', '2027-01-01');
  });
});
