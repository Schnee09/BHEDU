import { apiSuccess, createGetHandler, ValidationError } from '@/lib/api';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { attendanceQuerySchema } from '@/lib/schemas';

export const dynamic = 'force-dynamic';

/**
 * Student Attendance API
 * GET /api/student/attendance
 *
 * Returns personal attendance records for the authenticated student
 */
export const GET = createGetHandler(
  { allowedRoles: ['student'], permission: 'attendance.view' },
  async ({ user, searchParams }) => {
    const parsedQuery = attendanceQuerySchema.safeParse({
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
    });
    if (!parsedQuery.success) {
      throw new ValidationError(parsedQuery.error.issues[0]?.message || 'Khoảng ngày không hợp lệ');
    }
    const query = parsedQuery.data;
    const supabase = createServiceClient();
    const repository = new AttendanceRepository(supabase);

    const filters = {
      student_id: user.id,
      from_date: query.from_date,
      to_date: query.to_date,
    };

    const attendanceRecords = await repository.findAll(filters);

    return apiSuccess(attendanceRecords);
  }
);
