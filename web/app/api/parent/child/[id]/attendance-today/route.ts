import { apiSuccess, createGetHandler, ValidationError } from '@/lib/api';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { createServiceClient } from '@/lib/supabase/server';
import { uuidSchema } from '@/lib/schemas';
import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export const GET = createGetHandler(
  { allowedRoles: ['parent'], permission: 'attendance.view' },
  async ({ params, user }) => {
    const { id: childId } = params as { id: string };
    if (!uuidSchema.safeParse(childId).success) {
      throw new ValidationError('Mã học sinh không hợp lệ');
    }
    const supabase = createServiceClient();

    // 1. Verify parent-student relationship is approved
    const { data: link, error: linkError } = await supabase
      .from('parent_student_links')
      .select('id')
      .eq('parent_id', user.id)
      .eq('student_id', childId)
      .eq('status', 'approved')
      .maybeSingle();

    if (linkError) {
      logger.error('Failed to verify parent link for daily attendance', {
        error: linkError,
        parentId: user.id,
        studentId: childId,
      });
      return NextResponse.json({ error: 'Failed to verify student access' }, { status: 500 });
    }

    if (!link) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // 2. Fetch today's attendance status
    const today = getCurrentDateOnly();
    const { data: attendance, error: attError } = await supabase
      .from('attendance')
      .select('id, class_id, status, class:classes(id, name)')
      .eq('student_id', childId)
      .eq('date', today)
      .is('deleted_at', null);

    if (attError) {
      return NextResponse.json({ error: 'Failed to retrieve attendance' }, { status: 500 });
    }

    const records = (attendance || []).map((record) => {
      const classInfo = Array.isArray(record.class) ? record.class[0] : record.class;
      return {
        id: record.id,
        classId: record.class_id,
        className: classInfo?.name || 'Lớp học',
        status: record.status,
      };
    });

    return apiSuccess({
      marked: records.length > 0,
      status:
        records.length === 1 ? records[0]?.status : records.length > 1 ? 'multiple' : 'unknown',
      records,
    });
  }
);
