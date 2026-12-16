import { apiSuccess, createApiHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { FinanceRepository } from '@/lib/repositories/FinanceRepository';
import { refundPaymentSchema, uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';

export const POST = createApiHandler(
  { permission: 'finance.refund', bodySchema: refundPaymentSchema },
  async ({ body, params, user, request }) => {
    const paymentId = params.id;
    if (!paymentId || !uuidSchema.safeParse(paymentId).success) {
      throw new ValidationError('payment id must be a valid UUID');
    }
    const idempotencyKey = body.idempotency_key || request.headers.get('idempotency-key') || null;

    const repository = new FinanceRepository(createServiceClient());
    const refund = await repository.refundPayment({
      payment_id: paymentId,
      amount: body.amount,
      reason: body.reason,
      refunded_by: user.id,
      idempotency_key: idempotencyKey,
    });

    return apiSuccess(refund, { _status: 201 });
  }
);
