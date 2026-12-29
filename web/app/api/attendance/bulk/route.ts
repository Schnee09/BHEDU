/**
 * Attendance Bulk API (Unified)
 * POST /api/attendance/bulk
 *
 * Uses Repository pattern, Zod validation, CASL permissions
 */

import { NextResponse } from 'next/server';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { checkRateLimit, getRateLimitIdentifier, rateLimitConfigs } from '@/lib/auth/rateLimit';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { canAccessClass } from '@/lib/auth/classAccess';
import { type BulkAttendanceInput, bulkAttendanceSchema } from '@/lib/schemas';
import { logger } from '@/lib/logger';
import { notifyAttendanceAlerts } from '@/lib/notifications/academicAlerts';

// POST /api/attendance/bulk
export const POST = createApiHandler(
  {
    permission: 'attendance.mark',
    bodySchema: bulkAttendanceSchema,
  },
  async ({ request, body, user }) => {
    const identifier = getRateLimitIdentifier(request);
    const rateCheck = checkRateLimit(identifier, rateLimitConfigs.api);
    if (!rateCheck.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const supabase = createServiceClient();
    const canManageClass = await canAccessClass(
      supabase,
      { id: user.id, role: user.role },
      body.class_id
    );
    if (!canManageClass) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const studentIds = [...new Set(body.records.map((record) => record.student_id))];
    const { data: enrollments, error: enrollmentError } = await supabase
      .from('enrollments')
      .select('student_id')
      .eq('class_id', body.class_id)
      .in('student_id', studentIds)
      .lte('enrollment_date', body.date)
      .or(`end_date.is.null,end_date.gte.${body.date}`)
      .is('deleted_at', null);

    if (enrollmentError) {
      logger.error('Failed to verify enrollments before marking attendance', {
        enrollmentError,
        classId: body.class_id,
        date: body.date,
      });
      return NextResponse.json(
        { success: false, error: 'Không thể kiểm tra danh sách học sinh của lớp' },
        { status: 500 }
      );
    }

    const enrolledStudentIds = new Set((enrollments || []).map((row) => row.student_id));
    const invalidRecords = body.records.filter(
      (record) =>
        !enrolledStudentIds.has(record.student_id) && !record.enrollment_exception_reason?.trim()
    );
    if (invalidRecords.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Học sinh ngoài danh sách lớp cần có lý do điểm danh ngoại lệ',
        },
        { status: 400 }
      );
    }

    const repository = new AttendanceRepository(supabase);
    const result = await repository.createBulk({
      ...body,
      marked_by: user.id,
    } as BulkAttendanceInput);

    await notifyAttendanceAlerts({
      classId: body.class_id,
      date: body.date,
      records: body.records,
    });

    return apiSuccess(result, { _status: 201 });
  }
);
