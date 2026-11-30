import { apiPaginated, createGetHandler } from '@/lib/api';
import { GradeRepository } from '@/lib/repositories/GradeRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { parseBoundedInteger } from '@/lib/api/queryParams';

export const dynamic = 'force-dynamic';

/**
 * Student Grades API
 * GET /api/student/grades
 *
 * Returns personal grade records for the authenticated student
 */
export const GET = createGetHandler(
  { allowedRoles: ['student'], permission: 'grades.view' },
  async ({ user, searchParams }) => {
    const supabase = createServiceClient();
    const repo = new GradeRepository(supabase);

    const filters = {
      student_id: user.id,
      page: parseBoundedInteger(searchParams.get('page'), { defaultValue: 1, max: 10_000 }),
      pageSize: parseBoundedInteger(searchParams.get('pageSize') ?? searchParams.get('limit'), {
        defaultValue: 50,
        max: 100,
      }),
      subject_id: searchParams.get('subjectId') || undefined,
      semester: searchParams.get('semester') || undefined,
    };

    const { data: grades, total, page, pageSize } = await repo.findAll(filters);

    return apiPaginated(grades, {
      page,
      pageSize,
      total,
    });
  }
);
