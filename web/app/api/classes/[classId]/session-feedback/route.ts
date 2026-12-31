import { z } from 'zod';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { AuthorizationError, NotFoundError, ValidationError } from '@/lib/api/errors';
import { canAccessClass } from '@/lib/auth/classAccess';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { logger } from '@/lib/logger';
import { sendPushToUsers } from '@/lib/notifications/fcm';
import { buildSessionFeedbackNotifications } from '@/lib/notifications/sessionFeedback';
import { dateStringSchema, uuidSchema } from '@/lib/schemas/common';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const sessionFeedbackSchema = z.object({
  date: dateStringSchema.optional(),
  summary: z.string().trim().min(3, 'Nhận xét tối thiểu 3 ký tự').max(2000),
  homework: z.string().trim().max(1000).optional().nullable(),
  student_ids: z.array(uuidSchema).max(200).optional(),
  save_to_notes: z.boolean().optional().default(true),
});

/**
 * POST /api/classes/[classId]/session-feedback
 * Teacher / Management sends post-session feedback (optional homework) to parents & students
 * via in-app notifications + FCM push, optionally saving into student_notes.
 */
export const POST = createApiHandler(
  {
    permission: 'attendance.mark',
    bodySchema: sessionFeedbackSchema,
  },
  async ({ body, params, user }) => {
    const classId = params.classId as string;
    if (!uuidSchema.safeParse(classId).success) {
      throw new ValidationError('classId không hợp lệ');
    }

    const supabase = createServiceClient();
    const hasAccess = await canAccessClass(supabase, { id: user.id, role: user.role }, classId);
    if (!hasAccess) {
      throw new AuthorizationError('Bạn không có quyền gửi nhận xét cho lớp này.');
    }

    const { data: cls, error: clsError } = await supabase
      .from('classes')
      .select('id, name')
      .eq('id', classId)
      .maybeSingle();

    if (clsError) {
      logger.error('Failed to fetch class for session feedback', {
        error: clsError.message,
        classId,
      });
      throw clsError;
    }
    if (!cls) {
      throw new NotFoundError('Không tìm thấy lớp học.');
    }

    const { data: enrollments, error: enrollError } = await supabase
      .from('enrollments')
      .select('student_id')
      .eq('class_id', classId)
      .eq('status', 'enrolled')
      .is('deleted_at', null);

    if (enrollError) {
      logger.error('Failed to fetch enrollments for session feedback', {
        error: enrollError.message,
        classId,
      });
      throw enrollError;
    }

    const enrolledSet = new Set(
      (enrollments || [])
        .map((row: { student_id?: string | null }) => row.student_id)
        .filter(Boolean) as string[]
    );

    const targetStudentIds =
      body.student_ids && body.student_ids.length > 0
        ? Array.from(new Set(body.student_ids.filter((id) => enrolledSet.has(id))))
        : Array.from(enrolledSet);

    if (targetStudentIds.length === 0) {
      throw new ValidationError('Không có học sinh đang học phù hợp trong lớp để gửi nhận xét.');
    }

    const { data: parentLinks } = await supabase
      .from('parent_student_links')
      .select('parent_id, student_id, status')
      .in('student_id', targetStudentIds)
      .eq('status', 'approved');

    const date = body.date || getCurrentDateOnly();
    const payload = buildSessionFeedbackNotifications({
      className: cls.name,
      date,
      summary: body.summary,
      homework: body.homework,
      targetStudentIds,
      parentLinks: (parentLinks || []) as Array<{
        parent_id: string;
        student_id: string;
        status: string;
      }>,
    });

    if (payload.notificationRows.length > 0) {
      try {
        const { error: notifErr } = await supabase
          .from('notifications')
          .insert(payload.notificationRows);
        if (notifErr) {
          logger.warn('Session feedback notification insert warning', {
            error: notifErr.message,
          });
        }
      } catch (err) {
        logger.warn('Session feedback notification insert failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (payload.recipientIds.length > 0) {
      try {
        await sendPushToUsers(payload.recipientIds, payload.pushPayload);
      } catch (err) {
        logger.warn('Session feedback FCM dispatch failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    let notesSaved = 0;
    if (body.save_to_notes) {
      try {
        const noteRows = targetStudentIds.map((studentId) => ({
          student_id: studentId,
          content: payload.noteContent,
          created_by: user.id,
        }));
        const { error: notesErr } = await supabase.from('student_notes').insert(noteRows);
        if (notesErr) {
          if (notesErr.code !== '42P01' && notesErr.code !== 'PGRST205') {
            logger.warn('Session feedback student_notes insert warning', {
              error: notesErr.message,
            });
          }
        } else {
          notesSaved = noteRows.length;
        }
      } catch (err) {
        logger.warn('Session feedback student_notes insert failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return apiSuccess(
      {
        class_id: classId,
        class_name: cls.name,
        date,
        targeted_students: targetStudentIds.length,
        parents_notified: payload.parentIds.length,
        total_recipients: payload.recipientIds.length,
        notes_saved: notesSaved,
      },
      { _status: 201 }
    );
  }
);
