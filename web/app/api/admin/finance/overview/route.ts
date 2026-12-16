/**
 * Admin Finance Overview API
 * GET /api/admin/finance/overview
 */

import { apiSuccess, createGetHandler } from '@/lib/api';
import { financeService } from '@/lib/services';
import { ValidationError } from '@/lib/api/errors';
import { uuidSchema } from '@/lib/schemas';

export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const academicYearId = searchParams.get('academic_year_id');

  if (!academicYearId || !uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }

  const stats = await financeService.getOverview(academicYearId);
  return apiSuccess(stats);
});
