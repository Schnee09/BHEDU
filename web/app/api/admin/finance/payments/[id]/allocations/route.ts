import { apiSuccess, createApiHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { FinanceRepository } from '@/lib/repositories/FinanceRepository';
import { allocatePaymentSchema, uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';

export const POST = createApiHandler(
  { permission: 'finance.manage', bodySchema: allocatePaymentSchema },
  async ({ body, params, request }) => {
    const paymentId = params.id;
    if (!paymentId || !uuidSchema.safeParse(paymentId).success) {
      throw new ValidationError('payment id must be a valid UUID');
    }
    const idempotencyKey = body.idempotency_key || request.headers.get('idempotency-key') || null;
    const repository = new FinanceRepository(createServiceClient());
    return apiSuccess(
      await repository.allocateStudentPayment(paymentId, body.allocations, idempotencyKey)
    );
  }
);
