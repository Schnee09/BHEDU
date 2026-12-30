/**
 * Admin Finance In-App Tuition Reminder API
 * POST /api/admin/finance/reminders
 */

import { z } from 'zod';
import { apiSuccess, createApiHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { createServiceClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/paginate';
import { uuidSchema } from '@/lib/schemas';
import {
  getCalendarMonthPeriod,
  getCurrentDateOnly,
  type DatePeriod,
} from '@/lib/enrollments/effectiveDates';
import {
  buildTuitionReminderPayloads,
  type ReminderInvoiceInput,
} from '@/lib/finance/tuitionReminder';
import {
  normalizeTuitionReminderConfig,
  reminderAudienceSchema,
  TUITION_REMINDER_SETTINGS_KEY,
} from '@/lib/finance/reminderSettings';
import { sendPushToUsers } from '@/lib/notifications/fcm';

const reminderBodySchema = z.object({
  academic_year_id: uuidSchema,
  class_id: uuidSchema.optional(),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/, 'Tháng phải có định dạng YYYY-MM')
    .optional(),
  dry_run: z.boolean().optional(),
  audience: reminderAudienceSchema.optional(),
  student_ids: z.array(uuidSchema).optional(),
});

export const POST = createApiHandler(
  {
    permission: 'finance.manage',
    bodySchema: reminderBodySchema,
  },
  async ({ body }) => {
    let monthPeriod: DatePeriod | null = null;
    if (body.month) {
      try {
        monthPeriod = getCalendarMonthPeriod(`${body.month}-01`);
      } catch (err) {
        throw new ValidationError(err instanceof Error ? err.message : 'Tháng không hợp lệ');
      }
    }

    const supabase = createServiceClient();
    const todayIso = getCurrentDateOnly();

    const [settingsRes, invoices] = await Promise.all([
      supabase
        .from('settings')
        .select('value_json')
        .eq('key', TUITION_REMINDER_SETTINGS_KEY)
        .maybeSingle(),
      fetchAllPages<
        ReminderInvoiceInput & {
          student?:
            | { full_name?: string | null; student_code?: string | null }
            | Array<{ full_name?: string | null; student_code?: string | null }>
            | null;
        }
      >(async (from, to) => {
        let query = supabase
          .from('invoices')
          .select(
            'id, invoice_number, student_id, class_id, total_amount, paid_amount, due_date, status, student:profiles!invoices_student_id_fkey(full_name, student_code)'
          )
          .eq('academic_year_id', body.academic_year_id)
          .not('status', 'in', '("paid","cancelled","draft","refunded")');

        if (body.class_id) {
          query = query.eq('class_id', body.class_id);
        }
        if (monthPeriod) {
          query = query.gte('issue_date', monthPeriod.start).lte('issue_date', monthPeriod.end);
        }

        return query.order('id').range(from, to);
      }),
    ]);

    const config = normalizeTuitionReminderConfig(settingsRes.data?.value_json);
    const effectiveAudience = body.audience || config.audience;
    const excludedSet = new Set(config.excluded_student_ids);

    let normalizedInvoices: ReminderInvoiceInput[] = invoices.map((inv) => {
      const studentObj = Array.isArray(inv.student) ? inv.student[0] : inv.student;
      return {
        ...inv,
        student_name: studentObj?.full_name || null,
        student_code: studentObj?.student_code || null,
      };
    });

    const hasExplicitSelection = Array.isArray(body.student_ids);
    if (!body.dry_run && hasExplicitSelection) {
      const selectedSet = new Set(body.student_ids);
      normalizedInvoices = normalizedInvoices.filter((inv) => selectedSet.has(inv.student_id));
    }

    const studentIds = Array.from(new Set(normalizedInvoices.map((i) => i.student_id)));
    const classIds = Array.from(
      new Set(normalizedInvoices.map((i) => i.class_id).filter((id): id is string => Boolean(id)))
    );

    const [parentLinksRes, classesRes] = await Promise.all([
      studentIds.length > 0
        ? supabase
            .from('parent_student_links')
            .select('parent_id, student_id, status')
            .in('student_id', studentIds)
            .eq('status', 'approved')
        : Promise.resolve({ data: [], error: null }),
      classIds.length > 0
        ? supabase.from('classes').select('id, name').in('id', classIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    const classNameById = new Map<string, string>();
    for (const c of classesRes.data || []) {
      classNameById.set(c.id, c.name);
    }

    const isDryRun = Boolean(body.dry_run);
    const built = buildTuitionReminderPayloads({
      invoices: normalizedInvoices,
      parentLinks: parentLinksRes.data || [],
      classNameById,
      audience: effectiveAudience,
      // On dry_run we return ALL indebted students with `is_excluded` flagged below so the modal can display/toggle them.
      // When receptionist explicitly passes `student_ids`, respect their manual choice without silently excluding.
      excludedStudentIds: isDryRun || hasExplicitSelection ? [] : config.excluded_student_ids,
      includeExcludedInSummaries: isDryRun,
      todayIso,
    });

    const students = built.studentSummaries.map((s) => ({
      ...s,
      is_excluded: excludedSet.has(s.student_id),
    }));

    if (isDryRun || built.notifications.length === 0) {
      return apiSuccess({
        dryRun: isDryRun,
        sentCount: 0,
        plannedNotifications: built.notifications.length,
        notifiedParentsCount: built.notifiedParentsCount,
        notifiedStudentsCount: built.notifiedStudentsCount,
        unpaidInvoicesCount: built.unpaidInvoicesCount,
        studentsWithoutParentCount: built.studentsWithoutParentCount,
        effectiveAudience,
        students,
      });
    }

    // Insert notifications in chunks of 200
    for (let i = 0; i < built.notifications.length; i += 200) {
      const chunk = built.notifications.slice(i, i + 200);
      const { error } = await supabase.from('notifications').insert(chunk);
      if (error) {
        throw new Error(`Không thể gửi thông báo nhắc học phí: ${error.message}`);
      }
    }

    // Best-effort FCM push dispatch (safe no-op until Firebase env is configured)
    try {
      await Promise.allSettled(
        built.notifications.map((item) =>
          sendPushToUsers([item.user_id], {
            title: item.title,
            body: item.message,
            category: item.category,
            link: item.link,
          })
        )
      );
    } catch (pushErr) {
      console.warn('Tuition reminder push dispatch skipped:', pushErr);
    }

    return apiSuccess({
      dryRun: false,
      sentCount: built.notifications.length,
      plannedNotifications: built.notifications.length,
      notifiedParentsCount: built.notifiedParentsCount,
      notifiedStudentsCount: built.notifiedStudentsCount,
      unpaidInvoicesCount: built.unpaidInvoicesCount,
      studentsWithoutParentCount: built.studentsWithoutParentCount,
      effectiveAudience,
      students,
    });
  }
);
