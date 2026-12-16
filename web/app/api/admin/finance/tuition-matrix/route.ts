/**
 * Tuition Payment Matrix API
 * GET /api/admin/finance/tuition-matrix
 * POST /api/admin/finance/tuition-matrix
 */

import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { financeService } from '@/lib/services';
import { tuitionMatrixUpdateSchema, uuidSchema } from '@/lib/schemas';
import { ValidationError } from '@/lib/api/errors';
import { getCalendarMonthPeriod } from '@/lib/enrollments/effectiveDates';

export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const classId = searchParams.get('class_id');
  const academicYearId = searchParams.get('academic_year_id');
  const monthsStr = searchParams.get('months'); // Comma-separated list of dates, e.g. "2026-06-01,2026-07-01,2026-08-01"

  if (!classId || !academicYearId || !monthsStr) {
    throw new ValidationError('class_id, academic_year_id, and months are required');
  }
  if (!uuidSchema.safeParse(classId).success) {
    throw new ValidationError('class_id must be a valid UUID');
  }
  if (!uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }

  const months = monthsStr
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  if (months.length === 0 || months.length > 24) {
    throw new ValidationError('months must contain between 1 and 24 dates');
  }
  try {
    months.forEach(getCalendarMonthPeriod);
  } catch (err) {
    throw new ValidationError(err instanceof Error ? err.message : 'Invalid months format');
  }

  const data = await financeService.getTuitionMatrix(classId, academicYearId, months);

  return apiSuccess(data);
});

export const POST = createApiHandler(
  {
    permission: 'finance.manage',
    bodySchema: tuitionMatrixUpdateSchema,
  },
  async ({ body }) => {
    const result = await financeService.updateTuitionMatrix(
      body.classId,
      body.academicYearId,
      body.updates
    );

    return apiSuccess(result);
  }
);
