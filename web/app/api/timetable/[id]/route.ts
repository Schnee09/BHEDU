import { apiSuccess, createApiHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { TimetableRepository } from '@/lib/repositories/TimetableRepository';
import { updateTimetableSlotSchema } from '@/lib/schemas';
import { ConflictError, NotFoundError } from '@/lib/api/errors';
import { AuthorizationError } from '@/lib/api/errors';
import { canAccessTimetableSlot, canAccessTimetableTarget } from '@/lib/auth/classAccess';

export const PUT = createApiHandler(
  {
    permission: 'timetable.edit',
    bodySchema: updateTimetableSlotSchema,
  },
  async ({ body, params, user }) => {
    const id = params.id as string;
    const supabase = createServiceClient();
    const repository = new TimetableRepository(supabase);

    if (!(await canAccessTimetableSlot(supabase, user, id))) {
      throw new AuthorizationError('Bạn không có quyền cập nhật lịch học này.');
    }

    const changesTarget =
      body.class_id !== undefined || body.student_id !== undefined || body.teacher_id !== undefined;
    if (
      changesTarget &&
      !(await canAccessTimetableTarget(supabase, user, {
        classId: body.class_id,
        studentId: body.student_id,
        teacherId: body.teacher_id,
      }))
    ) {
      throw new AuthorizationError('Bạn không có quyền chuyển lịch sang đối tượng này.');
    }

    // Only run conflict check when scheduling fields are being changed
    const hasSchedulingFields =
      body.day_of_week !== undefined ||
      body.start_time !== undefined ||
      body.end_time !== undefined ||
      body.room !== undefined ||
      body.teacher_id !== undefined;
    if (hasSchedulingFields) {
      const existingSlot = await repository.findById(id);
      if (!existingSlot) {
        throw new NotFoundError('Không tìm thấy lịch học');
      }

      const conflictError = await repository.checkConflicts(
        {
          class_id: body.class_id !== undefined ? body.class_id : existingSlot.class_id,
          student_id: body.student_id !== undefined ? body.student_id : existingSlot.student_id,
          teacher_id: body.teacher_id !== undefined ? body.teacher_id : existingSlot.teacher_id,
          subject_id: body.subject_id !== undefined ? body.subject_id : existingSlot.subject_id,
          day_of_week: body.day_of_week !== undefined ? body.day_of_week : existingSlot.day_of_week,
          start_time: body.start_time !== undefined ? body.start_time : existingSlot.start_time,
          end_time: body.end_time !== undefined ? body.end_time : existingSlot.end_time,
          room: body.room !== undefined ? body.room : existingSlot.room,
        },
        id
      );
      if (conflictError) {
        throw new ConflictError(conflictError);
      }
    }

    const slot = await repository.update(id, body);

    // Transform (consistent with list/create)
    const transformedSlot = {
      ...slot,
      subject: (slot as any).subject,
      teacher: (slot as any).teacher,
      student: (slot as any).student,
      // Weekly notes not strictly needed on update return usually, unless UI expects it
    };

    return apiSuccess({ slot: transformedSlot });
  }
);

export const PATCH = PUT;

export const DELETE = createApiHandler(
  {
    permission: 'timetable.edit',
  },
  async ({ params, user }) => {
    const id = params.id as string;
    const supabase = createServiceClient();
    const repository = new TimetableRepository(supabase);

    if (!(await canAccessTimetableSlot(supabase, user, id))) {
      throw new AuthorizationError('Bạn không có quyền xóa lịch học này.');
    }

    await repository.delete(id);

    return apiSuccess({ success: true });
  }
);
