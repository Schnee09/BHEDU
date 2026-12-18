import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api/apiHandler';
import { parseBoundedInteger } from '@/lib/api/queryParams';
import { teacherService } from '@/lib/services/teacherService';
import { z } from 'zod';

/**
 * GET /api/tutors - List tutors (bounded pagination)
 */
export const GET = createGetHandler({ permission: 'users.view' }, async ({ searchParams }) => {
  const search = searchParams.get('search') || undefined;
  const page = parseBoundedInteger(searchParams.get('page'), { defaultValue: 1, max: 1000 });
  const limit = parseBoundedInteger(searchParams.get('limit'), { defaultValue: 100, max: 500 });
  const tutors = await teacherService.getTutors({ search, page, limit });
  return apiSuccess({ tutors });
});

/**
 * POST /api/tutors - Create new tutor
 */
export const POST = createApiHandler(
  {
    permission: 'users.create',
    bodySchema: z.object({
      full_name: z.string().min(1),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      specialization: z.string().optional(),
      teaching_subjects: z.array(z.string()).optional(),
      hourly_rate: z.number().min(0).optional(),
      bio: z.string().optional(),
    }),
  },
  async ({ body }) => {
    const tutor = await teacherService.createTutor(body);
    return apiSuccess({ tutor }, { message: 'Gia sư đã được tạo thành công' });
  }
);
