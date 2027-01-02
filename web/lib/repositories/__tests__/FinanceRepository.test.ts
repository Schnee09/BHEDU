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
      message: 'Khoản thanh toán và hóa đơn phải thuộc cùng một học sinh.',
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
  for (const method of ['select', 'eq', 'gte', 'lt', 'or', 'ilike', 'order']) {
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

  it('filters the complete calendar month by billing_period (falling back to issue_date for legacy invoices)', async () => {
    const invoiceQuery = createInvoiceQuery();
    const supabase = { from: jest.fn().mockReturnValue(invoiceQuery) };

    await new FinanceRepository(supabase as never).findInvoices({ month: '2026-12-01' });

    expect(invoiceQuery.or).toHaveBeenCalledWith(
      'and(billing_period.gte.2026-12-01,billing_period.lt.2027-01-01),and(billing_period.is.null,issue_date.gte.2026-12-01,issue_date.lt.2027-01-01)'
    );
  });

  it('sanitizes search terms and resolves matching students before filtering invoices', async () => {
    const invoiceQuery = createInvoiceQuery();
    const profileQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      or: jest.fn(),
      limit: jest.fn(),
    };
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.or.mockReturnValue(profileQuery);
    profileQuery.limit.mockResolvedValue({ data: [{ id: 'student-1' }], error: null });

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'invoices') return invoiceQuery;
        if (table === 'profiles') return profileQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    };

    await new FinanceRepository(supabase as never).findInvoices({ search: 'An, (HS01)%_' });

    expect(profileQuery.or).toHaveBeenCalledWith(
      'full_name.ilike.%An HS01%,student_code.ilike.%An HS01%'
    );
    expect(invoiceQuery.or).toHaveBeenCalledWith(
      'invoice_number.ilike.%An HS01%,student_id.in.(student-1)'
    );
  });

  it('skips search filter when input only contains PostgREST metacharacters', async () => {
    const invoiceQuery = createInvoiceQuery();
    const supabase = { from: jest.fn().mockReturnValue(invoiceQuery) };

    await new FinanceRepository(supabase as never).findInvoices({ search: '%_,().*' });

    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(invoiceQuery.or).not.toHaveBeenCalled();
    expect(invoiceQuery.ilike).not.toHaveBeenCalled();
  });

  it('excludes cancelled invoices from overview counts and totals', async () => {
    const overviewQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      order: jest.fn(),
      range: jest.fn(),
    };
    overviewQuery.select.mockReturnValue(overviewQuery);
    overviewQuery.eq.mockReturnValue(overviewQuery);
    overviewQuery.order.mockReturnValue(overviewQuery);
    overviewQuery.range.mockResolvedValue({
      data: [
        { total_amount: 1_000_000, paid_amount: 1_000_000, status: 'paid' },
        { total_amount: 800_000, paid_amount: 0, status: 'pending' },
        { total_amount: 1_200_000, paid_amount: 0, status: 'cancelled' },
      ],
      error: null,
    });
    const supabase = { from: jest.fn().mockReturnValue(overviewQuery) };

    const overview = await new FinanceRepository(supabase as never).getOverviewStats('year-1');

    expect(overviewQuery.order).toHaveBeenCalledWith('id', { ascending: true });
    expect(overviewQuery.range).toHaveBeenCalledWith(0, 999);
    expect(overview).toEqual({
      totalInvoiced: 1_800_000,
      totalPaid: 1_000_000,
      totalDebt: 800_000,
      paymentRate: 55.56,
      totalInvoicesCount: 2,
      paidInvoicesCount: 1,
      pendingInvoicesCount: 1,
      overdueInvoicesCount: 0,
    });
  });

  it('paginates getOverviewStats beyond the 1,000-row PostgREST cap', async () => {
    const page1 = [
      ...Array.from({ length: 999 }, () => ({
        total_amount: 1_000_000,
        paid_amount: 1_000_000,
        status: 'paid',
      })),
      { total_amount: 999_000, paid_amount: 0, status: 'cancelled' },
    ];
    const page2 = [
      ...Array.from({ length: 500 }, () => ({
        total_amount: 1_000_000,
        paid_amount: 500_000,
        status: 'partial',
      })),
      { total_amount: 500_000, paid_amount: 0, status: 'overdue' },
      { total_amount: 500_000, paid_amount: 0, status: 'pending' },
      { total_amount: 700_000, paid_amount: 0, status: 'cancelled' },
      { total_amount: 300_000, paid_amount: 300_000, status: 'paid' },
    ];

    const overviewQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      order: jest.fn(),
      range: jest.fn(),
    };
    overviewQuery.select.mockReturnValue(overviewQuery);
    overviewQuery.eq.mockReturnValue(overviewQuery);
    overviewQuery.order.mockReturnValue(overviewQuery);
    overviewQuery.range
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });

    const supabase = { from: jest.fn().mockReturnValue(overviewQuery) };
    const overview = await new FinanceRepository(supabase as never).getOverviewStats('year-1');

    expect(overviewQuery.range).toHaveBeenCalledTimes(2);
    expect(overviewQuery.range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(overviewQuery.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(overview).toEqual({
      totalInvoiced: 1_500_300_000,
      totalPaid: 1_249_300_000,
      totalDebt: 251_000_000,
      paymentRate: 83.27,
      totalInvoicesCount: 1502,
      paidInvoicesCount: 1000,
      pendingInvoicesCount: 501,
      overdueInvoicesCount: 1,
    });
  });

  it('uses the finance_overview_stats RPC fast path when available', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: {
        totalInvoiced: '1680985000',
        totalPaid: '1608950000',
        totalDebt: '72035000',
        paymentRate: '95.71',
        totalInvoicesCount: 1481,
        paidInvoicesCount: 1413,
        pendingInvoicesCount: 0,
        overdueInvoicesCount: 68,
      },
      error: null,
    });
    const from = jest.fn();
    const overview = await new FinanceRepository({ rpc, from } as never).getOverviewStats('year-1');

    expect(rpc).toHaveBeenCalledWith('finance_overview_stats', {
      p_academic_year_id: 'year-1',
    });
    expect(from).not.toHaveBeenCalled();
    expect(overview).toEqual({
      totalInvoiced: 1_680_985_000,
      totalPaid: 1_608_950_000,
      totalDebt: 72_035_000,
      paymentRate: 95.71,
      totalInvoicesCount: 1481,
      paidInvoicesCount: 1413,
      pendingInvoicesCount: 0,
      overdueInvoicesCount: 68,
    });
  });

  it('falls back to paged invoice scan when finance_overview_stats RPC is missing', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'function not found in schema cache' },
    });
    const overviewQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      order: jest.fn(),
      range: jest.fn(),
    };
    overviewQuery.select.mockReturnValue(overviewQuery);
    overviewQuery.eq.mockReturnValue(overviewQuery);
    overviewQuery.order.mockReturnValue(overviewQuery);
    overviewQuery.range.mockResolvedValue({
      data: [{ total_amount: 500_000, paid_amount: 500_000, status: 'paid' }],
      error: null,
    });
    const from = jest.fn().mockReturnValue(overviewQuery);

    const overview = await new FinanceRepository({ rpc, from } as never).getOverviewStats('year-1');

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith('invoices');
    expect(overview.paidInvoicesCount).toBe(1);
  });
});
