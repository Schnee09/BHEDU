import { apiSuccess, createApiHandler } from '@/lib/api';
import { ConflictError, ValidationError } from '@/lib/api/errors';
import { confirmBankTransactionSchema, uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';

export const POST = createApiHandler(
  { permission: 'finance.manage', bodySchema: confirmBankTransactionSchema },
  async ({ params, body, user }) => {
    if (!params.id || !uuidSchema.safeParse(params.id).success) {
      throw new ValidationError('transaction id must be a valid UUID');
    }

    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc('confirm_bank_transaction_payment', {
      p_transaction_id: params.id,
      p_student_id: body.student_id,
      p_payment_method_id: body.payment_method_id,
      p_allocations: body.allocations,
      p_reviewed_by: user.id,
      p_notes: body.notes || null,
    });
    if (error) {
      if (error.code === '23505') {
        throw new ConflictError(error.message || 'Giao dịch này đã được xử lý');
      }
      if (
        error.code === 'P0001' ||
        error.code === '23514' ||
        error.code === '22P02' ||
        error.code === '22003'
      ) {
        throw new ValidationError(error.message);
      }
      throw error;
    }
    return apiSuccess(data);
  }
);
