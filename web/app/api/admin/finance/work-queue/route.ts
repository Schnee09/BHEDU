import { apiSuccess, createGetHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';

export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const academicYearId = searchParams.get('academic_year_id') || null;
  if (academicYearId && !uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }
  const { data, error } = await createServiceClient().rpc('finance_work_queue_summary', {
    p_academic_year_id: academicYearId,
  });
  if (error) throw error;
  return apiSuccess(data);
});
