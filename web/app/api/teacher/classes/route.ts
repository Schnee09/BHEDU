import { apiSuccess, createGetHandler } from '@/lib/api';
import { classService } from '@/lib/services';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Teacher Classes API
 * GET /api/teacher/classes
 *
 * Returns a list of classes taught by the authenticated teacher
 */
export const GET = createGetHandler(
  { allowedRoles: ['teacher'], permission: 'classes.view' },
  async ({ user }) => {
    // Standardize filters for classService
    const filters = {
      teacherId: user.id,
      status: 'active' as const,
      pageSize: 100,
    };

    const { classes } = await classService.getClasses(filters);
    const activeClasses = classes.filter((cls: any) => !cls.deleted_at);

    if (activeClasses.length === 0) {
      return apiSuccess([]);
    }

    const classIds = activeClasses.map((cls: any) => cls.id).filter(Boolean);
    const subjectIds = Array.from(
      new Set(activeClasses.map((cls: any) => cls.subject_id).filter(Boolean))
    );
    const supabase = createServiceClient();

    const [enrollmentCounts, subjectsRes] = await Promise.all([
      classService.getEnrollmentCountsByClassIds(classIds),
      subjectIds.length > 0
        ? supabase.from('subjects').select('id, name, code').in('id', subjectIds)
        : Promise.resolve({ data: [] }),
    ]);

    const subjectMap = new Map(
      (
        (subjectsRes as { data?: Array<{ id: string; name: string; code: string }> | null }).data ||
        []
      ).map((subject) => [subject.id, subject])
    );

    const enrichedClasses = activeClasses.map((cls: any) => {
      const enrollmentCount = enrollmentCounts.get(cls.id) ?? 0;
      const subject =
        cls.subject ??
        (cls.subject_id ? (subjectMap.get(cls.subject_id) ?? null) : null) ??
        cls.teacher?.subjects ??
        null;

      return {
        ...cls,
        subject,
        enrollment_count: enrollmentCount,
        _count: {
          enrollments: enrollmentCount,
        },
      };
    });

    return apiSuccess(enrichedClasses);
  }
);
