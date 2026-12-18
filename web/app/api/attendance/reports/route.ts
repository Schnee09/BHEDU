import { apiSuccess, createGetHandler } from '@/lib/api/apiHandler';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { canAccessClass, canAccessStudent } from '@/lib/auth/classAccess';
import { AuthorizationError, ValidationError } from '@/lib/api/errors';
import { attendanceQuerySchema } from '@/lib/schemas';

/**
 * Attendance Reports API
 * GET /api/attendance/reports
 */
export const GET = createGetHandler(
  { permission: 'attendance.view' },
  async ({ searchParams, user }) => {
    const parsedQuery = attendanceQuerySchema.safeParse({
      page: searchParams.get('page') || undefined,
      limit: searchParams.get('limit') || undefined,
      class_id: searchParams.get('classId') || undefined,
      student_id: searchParams.get('studentId') || undefined,
      from_date: searchParams.get('from_date') || searchParams.get('startDate') || undefined,
      to_date: searchParams.get('to_date') || searchParams.get('endDate') || undefined,
      status: searchParams.get('status') || undefined,
    });
    if (!parsedQuery.success) {
      throw new ValidationError(parsedQuery.error.issues[0]?.message || 'Bộ lọc không hợp lệ');
    }

    const supabase = createServiceClient();
    const repository = new AttendanceRepository(supabase);
    const query = parsedQuery.data;

    const filters = {
      page: query.page,
      limit: query.limit,
      class_id: query.class_id,
      student_id: query.student_id,
      from_date: query.from_date,
      to_date: query.to_date,
      status: query.status,
    };

    // Force personal scoping for students
    if (user.role === 'student') {
      filters.student_id = user.id;
    }

    if (user.role === 'parent') {
      if (!filters.student_id) {
        throw new ValidationError('studentId is required for parent attendance reports');
      }

      const allowed = await canAccessStudent(
        supabase,
        { id: user.id, role: user.role },
        filters.student_id
      );
      if (!allowed) {
        throw new AuthorizationError('You are not linked to this student');
      }
    }

    const isManagement = ['admin', 'owner', 'super_admin'].includes(user.role);
    if (!isManagement && !['student', 'parent'].includes(user.role)) {
      if (!filters.class_id) {
        throw new ValidationError('classId is required for class-scoped attendance reports');
      }

      const allowed = await canAccessClass(
        supabase,
        { id: user.id, role: user.role },
        filters.class_id
      );
      if (!allowed) {
        throw new AuthorizationError('You are not assigned to this class');
      }
    }

    const report = await repository.findAll(filters);

    return apiSuccess(report);
  }
);
