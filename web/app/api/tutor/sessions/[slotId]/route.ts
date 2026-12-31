import { z } from 'zod';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { AuthorizationError, NotFoundError } from '@/lib/api/errors';
import { createServiceClient } from '@/lib/supabase/server';
import { TimetableRepository } from '@/lib/repositories/TimetableRepository';
import { dateStringSchema } from '@/lib/schemas/common';
import { logger } from '@/lib/logger';
import { sendPushToUsers } from '@/lib/notifications/fcm';
import {
  TUTORING_STATUS_LABELS,
  formatTutoringSessionNote,
  getVietnamWeekStartDate,
} from '@/lib/tutoring/sessionNote';

export const dynamic = 'force-dynamic';

const updateTutorSessionSchema = z.object({
  status: z.enum(['scheduled', 'completed', 'cancelled', 'makeup']),
  feedback: z.string().trim().max(2000).optional().nullable(),
  week_start_date: dateStringSchema.optional(),
  notify_parent: z.boolean().optional().default(false),
});

const GLOBAL_ROLES = ['admin', 'owner', 'super_admin', 'staff'];

/**
 * PATCH /api/tutor/sessions/[slotId]
 * Checks in / updates weekly status & feedback for a 1-1 tutoring slot
 * stored in weekly_notes (no schema migration required).
 */
export const PATCH = createApiHandler(
  {
    permission: 'tutoring.sessions.manage',
    bodySchema: updateTutorSessionSchema,
  },
  async ({ body, params, user }) => {
    const slotId = params.slotId as string;
    const supabase = createServiceClient();

    const { data: slot, error: slotError } = await supabase
      .from('timetable_slots')
      .select(
        `
        id,
        student_id,
        teacher_id,
        day_of_week,
        start_time,
        end_time,
        subject:subjects (name),
        student:profiles!timetable_slots_student_id_fkey (id, full_name)
      `
      )
      .eq('id', slotId)
      .is('deleted_at', null)
      .maybeSingle();

    if (slotError) {
      logger.error('Failed to fetch tutoring slot:', slotError, { slotId });
      throw slotError;
    }

    if (!slot || !slot.student_id) {
      throw new NotFoundError('Không tìm thấy buổi học kèm.');
    }

    const isGlobal = GLOBAL_ROLES.includes(user.role);
    if (!isGlobal) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      const profileId = profile?.id || user.id;
      const isOwner = slot.teacher_id === profileId || slot.teacher_id === user.id;
      if (!isOwner) {
        throw new AuthorizationError('Bạn không có quyền cập nhật buổi học kèm này.');
      }
    }

    const weekStartDate = body.week_start_date || getVietnamWeekStartDate();
    const trimmedFeedback = (body.feedback || '').trim();
    const formattedNote = formatTutoringSessionNote(body.status, trimmedFeedback);

    const repository = new TimetableRepository(supabase);
    if (formattedNote) {
      await repository.saveWeeklyNote(slotId, weekStartDate, formattedNote);
    } else {
      await repository.deleteWeeklyNote(slotId, weekStartDate);
    }

    let notifiedCount = 0;
    if (body.notify_parent && slot.student_id) {
      try {
        const { data: links } = await supabase
          .from('parent_student_links')
          .select('parent_id')
          .eq('student_id', slot.student_id)
          .eq('status', 'approved');

        const parentIds = (links || [])
          .map((l: { parent_id?: string | null }) => l.parent_id)
          .filter((id): id is string => Boolean(id));
        const recipients = Array.from(new Set([...parentIds, slot.student_id]));

        const studentObj = Array.isArray(slot.student) ? slot.student[0] : slot.student;
        const subjectObj = Array.isArray(slot.subject) ? slot.subject[0] : slot.subject;
        const studentName = studentObj?.full_name || 'học sinh';
        const subjectText = subjectObj?.name ? ` (${subjectObj.name})` : '';
        const statusLabel = TUTORING_STATUS_LABELS[body.status];

        const title = `Nhận xét học kèm: ${statusLabel}`;
        const message = trimmedFeedback
          ? `Buổi học kèm${subjectText} của ${studentName} (${statusLabel}): ${trimmedFeedback}`
          : `Buổi học kèm${subjectText} của ${studentName} đã cập nhật trạng thái: ${statusLabel}.`;

        const notifRows = recipients.map((userId) => ({
          user_id: userId,
          title,
          message,
          type: 'info',
          category: 'academic',
          link: '/dashboard/timetable',
          is_read: false,
        }));

        await supabase.from('notifications').insert(notifRows);
        await sendPushToUsers(recipients, {
          title,
          body: message,
          category: 'academic',
          link: '/dashboard/timetable',
        });
        notifiedCount = recipients.length;
      } catch (notifyErr) {
        logger.warn('Failed to send tutoring feedback notifications', {
          error: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
        });
      }
    }

    return apiSuccess({
      slot_id: slotId,
      week_start_date: weekStartDate,
      session_status: body.status,
      session_feedback: trimmedFeedback,
      weekly_note: formattedNote || null,
      notified_count: notifiedCount,
    });
  }
);
