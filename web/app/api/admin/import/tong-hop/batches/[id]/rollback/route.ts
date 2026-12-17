import { apiSuccess, createApiHandler } from '@/lib/api/apiHandler';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/api/errors';
import { uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';
import { rollbackTongHopBatch } from '@/lib/imports/tongHopImporter';
import { assertTongHopImportPermissions } from '@/lib/imports/tongHopRouteHelper';

export const POST = createApiHandler(
  { permission: 'students.import' },
  async ({ params, user }) => {
    await assertTongHopImportPermissions(user);
    const batchId = params.id as string;
    if (!uuidSchema.safeParse(batchId).success) {
      throw new ValidationError('Mã batch import không hợp lệ');
    }

    const supabase = createServiceClient();
    try {
      const result = await rollbackTongHopBatch(supabase, batchId, user.id);
      return apiSuccess(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể rollback batch';
      if (message.includes('Không tìm thấy batch')) {
        throw new NotFoundError(message);
      }
      if (message.includes('đã được rollback') || message.includes('đã phát sinh')) {
        throw new ConflictError(message);
      }
      throw new ValidationError(message);
    }
  }
);
