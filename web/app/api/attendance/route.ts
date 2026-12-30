/**
 * Attendance API (Unified)
 * GET/POST /api/attendance
 *
 * Uses Repository pattern, Zod validation, CASL permissions
 */

import { NextResponse } from 'next/server';
import { apiPaginated, apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { checkRateLimit, getRateLimitIdentifier, rateLimitConfigs } from '@/lib/auth/rateLimit';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { canAccessClass } from '@/lib/auth/classAccess';
import { attendanceQuerySchema, createAttendanceSchema } from '@/lib/schemas';
import { logger } from '@/lib/logger';
import { notifyAttendanceAlerts } from '@/lib/notifications/academicAlerts';
import { summarizeAttendanceStatuses } from '@/lib/attendance/metrics';

// GET /api/attendance
export const GET = createGetHandler(
  { permission: 'attendance.view' },
  async ({ request, user, searchParams }) => {
    const identifier = getRateLimitIdentifier(request);
    const rateCheck = checkRateLimit(identifier, rateLimitConfigs.api);
    if (!rateCheck.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const params: Record<string, any> = {};
    searchParams.forEach((value, key) => {
      params[key] = value;
    });

    const validatedQuery = attendanceQuerySchema.parse(params);

    const supabase = createServiceClient();
    const repository = new AttendanceRepository(supabase);
    const respondWithAttendance = async (filters: Parameters<typeof repository.findAll>[0]) => {
      const [{ data, ...pagination }, summary] = await Promise.all([
        repository.findAll(filters),
        repository.getSummary(filters),
      ]);
      return apiPaginated(data, pagination, { summary });
    };

    if (['admin', 'super_admin', 'owner', 'staff'].includes(user.role)) {
      return respondWithAttendance(validatedQuery);
    }

    if (user.role === 'tutor') {
      return apiPaginated(
        [],
        { page: 1, pageSize: validatedQuery.limit || 50, total: 0 },
        { summary: summarizeAttendanceStatuses([]) }
      );
    }

    if (!['student', 'parent'].includes(user.role)) {
      const { data: assignedClasses, error: classError } = await supabase
        .from('classes')
        .select('id')
        .eq('teacher_id', user.id);

      if (classError) {
        return NextResponse.json(
          { success: false, error: 'Failed to verify class access' },
          { status: 500 }
        );
      }

      const assignedClassIds = (assignedClasses || []).map((item) => item.id);
      if (validatedQuery.class_id && !assignedClassIds.includes(validatedQuery.class_id)) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }

      const teacherConfig = validatedQuery.class_id
        ? validatedQuery
        : { ...validatedQuery, class_ids: assignedClassIds };
      return respondWithAttendance(teacherConfig);
    }

    if (user.role === 'student') {
      const studentConfig = {
        ...validatedQuery,
        student_id: user.id,
      };
      return respondWithAttendance(studentConfig);
    }

    if (user.role === 'parent') {
      let studentId = validatedQuery.student_id;

      // If not specified, get first approved student ID
      if (!studentId) {
        const { data: links } = await supabase
          .from('parent_student_links')
          .select('student_id')
          .eq('parent_id', user.id)
          .eq('status', 'approved')
          .limit(1);

        if (!links || links.length === 0) {
          return apiPaginated([], { page: 1, pageSize: 50, total: 0 });
        }
        studentId = links[0]!.student_id;
      } else {
        // Verify relationship
        const { data: link } = await supabase
          .from('parent_student_links')
          .select('id')
          .eq('parent_id', user.id)
          .eq('student_id', studentId)
          .eq('status', 'approved')
          .maybeSingle();

        if (!link) {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }
      }

      const parentConfig = {
        ...validatedQuery,
        student_id: studentId,
      };
      return respondWithAttendance(parentConfig);
    }

    return apiPaginated([], { page: 1, pageSize: 50, total: 0 });
  }
);

// POST /api/attendance
export const POST = createApiHandler(
  {
    permission: 'attendance.mark',
    bodySchema: createAttendanceSchema,
  },
  async ({ request, body, user }) => {
    const identifier = getRateLimitIdentifier(request);
    const rateCheck = checkRateLimit(identifier, rateLimitConfigs.api);
    if (!rateCheck.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const supabase = createServiceClient();
    if (!(await canAccessClass(supabase, { id: user.id, role: user.role }, body.class_id))) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const { data: enrollment, error: enrollmentError } = await supabase
      .from('enrollments')
      .select('student_id')
      .eq('class_id', body.class_id)
      .eq('student_id', body.student_id)
      .lte('enrollment_date', body.date)
      .or(`end_date.is.null,end_date.gte.${body.date}`)
      .is('deleted_at', null)
      .maybeSingle();

    if (enrollmentError) {
      logger.error('Failed to verify enrollment before marking attendance', {
        enrollmentError,
        classId: body.class_id,
        studentId: body.student_id,
        date: body.date,
      });
      return NextResponse.json(
        { success: false, error: 'Không thể kiểm tra danh sách học sinh của lớp' },
        { status: 500 }
      );
    }

    if (!enrollment && !body.enrollment_exception_reason?.trim()) {
      return NextResponse.json(
        { success: false, error: 'Học sinh ngoài danh sách lớp cần có lý do điểm danh ngoại lệ' },
        { status: 400 }
      );
    }

    const repository = new AttendanceRepository(supabase);
    const record = await repository.create({
      ...body,
      marked_by: user.id,
    });

    if (body.status === 'absent' || body.status === 'late') {
      await notifyAttendanceAlerts({
        classId: body.class_id,
        date: body.date,
        records: [{ student_id: body.student_id, status: body.status, notes: body.notes }],
      });
    }

    return apiSuccess(record, { _status: 201 });
  }
);
