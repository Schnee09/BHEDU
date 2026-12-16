/**
 * Record Payment for Invoice API
 * POST /api/admin/finance/invoices/[id]/pay
 */

import { apiSuccess, createApiHandler } from '@/lib/api';
import { financeService } from '@/lib/services';
import { recordPaymentSchema, uuidSchema } from '@/lib/schemas';
import { ValidationError } from '@/lib/api/errors';

export const POST = createApiHandler(
  {
    permission: 'finance.manage',
    bodySchema: recordPaymentSchema.omit({ student_id: true }), // student_id is fetched from invoice
  },
  async ({ body, params, user, request }) => {
    const { id: invoiceId } = params;

    if (!invoiceId || !uuidSchema.safeParse(invoiceId).success) {
      throw new ValidationError('invoice id must be a valid UUID');
    }

    const idempotencyKey = body.idempotency_key || request.headers.get('idempotency-key') || null;

    const payment = await financeService.payInvoice(invoiceId, {
      payment_method_id: body.payment_method_id,
      amount: body.amount,
      reference_number: body.reference_number,
      payment_date: body.payment_date,
      notes: body.notes,
      received_by: user.id,
      idempotency_key: idempotencyKey,
    });

    return apiSuccess(payment, { _status: 201 });
  }
);
