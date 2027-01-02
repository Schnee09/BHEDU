import { apiPaginated, apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { FinanceRepository } from '@/lib/repositories/FinanceRepository';
import { receiveStudentPaymentSchema, uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { ValidationError } from '@/lib/api/errors';

export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const academicYearId = searchParams.get('academic_year_id');
  const page = Number(searchParams.get('page') || '1');
  const pageSize = Number(searchParams.get('limit') || '25');
  if (!Number.isInteger(page) || page < 1) {
    throw new ValidationError('page must be a positive integer');
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ValidationError('limit must be an integer between 1 and 100');
  }
  if (academicYearId && !uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }
  const start = (page - 1) * pageSize;

  const supabase = createServiceClient();
  let paymentIds: string[] | null = null;

  if (academicYearId) {
    const { count: anyPaymentsCount, error: countError } = await supabase
      .from('payments')
      .select('id', { count: 'exact', head: true });
    if (countError) {
      throw new Error(`Failed to check payments count: ${countError.message}`);
    }
    if (!anyPaymentsCount) {
      return apiPaginated([], { page, pageSize, total: 0 });
    }

    const [yearResult, allocationsResult, directPaymentsResult] = await Promise.all([
      supabase
        .from('academic_years')
        .select('id, start_date, end_date')
        .eq('id', academicYearId)
        .maybeSingle(),
      fetchAllPages<{ payment_id: string }>((from, to) =>
        supabase
          .from('payment_allocations')
          .select('payment_id, invoice:invoices!inner(academic_year_id)')
          .eq('invoice.academic_year_id', academicYearId)
          .order('id', { ascending: true })
          .range(from, to)
      ).then(
        (data) => ({ data, error: null as string | null }),
        (err) => ({
          data: [] as Array<{ payment_id: string }>,
          error: err instanceof Error ? err.message : String(err),
        })
      ),
      fetchAllPages<{ id: string }>((from, to) =>
        supabase
          .from('payments')
          .select('id, invoice:invoices!inner(academic_year_id)')
          .eq('invoice.academic_year_id', academicYearId)
          .order('id', { ascending: true })
          .range(from, to)
      ).then(
        (data) => ({ data, error: null as string | null }),
        (err) => ({
          data: [] as Array<{ id: string }>,
          error: err instanceof Error ? err.message : String(err),
        })
      ),
    ]);

    if (yearResult.error) {
      throw new Error(`Failed to fetch academic year: ${yearResult.error.message}`);
    }
    const academicYear = yearResult.data;
    if (!academicYear) return apiPaginated([], { page, pageSize, total: 0 });

    if (allocationsResult.error !== null) {
      throw new Error(`Failed to filter payments: ${allocationsResult.error}`);
    }
    if (directPaymentsResult.error !== null) {
      throw new Error(`Failed to filter direct payments: ${directPaymentsResult.error}`);
    }

    const yearPaymentIds = new Set(allocationsResult.data.map((row) => row.payment_id));
    directPaymentsResult.data.forEach((row) => yearPaymentIds.add(row.id));

    let unallocatedCandidates: Array<{ id: string; allocations: Array<{ id: string }> | null }>;
    try {
      unallocatedCandidates = await fetchAllPages((from, to) => {
        let unallocatedQuery = supabase
          .from('payments')
          .select('id, allocations:payment_allocations(id)')
          .is('invoice_id', null)
          .in('status', ['completed', 'received', 'verified', 'refunded']);
        if (academicYear.start_date) {
          unallocatedQuery = unallocatedQuery.gte('payment_date', academicYear.start_date);
        }
        if (academicYear.end_date) {
          unallocatedQuery = unallocatedQuery.lte('payment_date', academicYear.end_date);
        }
        return unallocatedQuery.order('id', { ascending: true }).range(from, to);
      });
    } catch (unallocatedError) {
      const message =
        unallocatedError instanceof Error ? unallocatedError.message : String(unallocatedError);
      throw new Error(`Failed to filter unallocated payments: ${message}`);
    }
    unallocatedCandidates.forEach((row) => {
      if (!row.allocations || row.allocations.length === 0) {
        yearPaymentIds.add(row.id);
      }
    });

    paymentIds = [...yearPaymentIds];
    if (paymentIds.length === 0) return apiPaginated([], { page, pageSize, total: 0 });
  }

  let query = supabase
    .from('payments')
    .select(
      `
        id, receipt_number, amount, refunded_amount, payment_date, status,
        reference_number, notes, created_at,
        student:profiles!payments_student_id_fkey(id, full_name, student_code),
        payment_method:payment_methods(id, name, type),
        invoice:invoices(id, invoice_number, academic_year_id, total_amount),
        allocations:payment_allocations(id, amount, invoice:invoices(id, invoice_number, academic_year_id, total_amount, paid_amount, status)),
        refunds:payment_refunds(id, refund_number, amount, reason, refunded_at)
      `,
      { count: 'exact' }
    )
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false })
    .range(start, start + pageSize - 1);

  if (paymentIds) query = query.in('id', paymentIds);

  const { data, error, count } = await query;
  if (error) throw new Error(`Failed to fetch payments: ${error.message}`);

  return apiPaginated(data || [], { page, pageSize, total: count || 0 });
});

export const POST = createApiHandler(
  { permission: 'finance.manage', bodySchema: receiveStudentPaymentSchema },
  async ({ body, user, request }) => {
    const idempotencyKey = body.idempotency_key || request.headers.get('idempotency-key') || null;
    const repository = new FinanceRepository(createServiceClient());
    const payment = await repository.receiveStudentPayment({
      ...body,
      received_by: user.id,
      idempotency_key: idempotencyKey,
    });
    return apiSuccess(payment, { _status: 201 });
  }
);
