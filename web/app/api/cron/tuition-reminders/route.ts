import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/paginate';
import {
  buildDeduplicatedCronReminders,
  getCronDueDateCutoff,
  type RecentNotificationKeyInput,
} from '@/lib/finance/cronTuitionReminder';
import {
  normalizeTuitionReminderConfig,
  shouldRunAutoReminderNow,
  TUITION_REMINDER_SETTINGS_KEY,
} from '@/lib/finance/reminderSettings';
import type { ReminderInvoiceInput } from '@/lib/finance/tuitionReminder';
import { sendPushToUsers } from '@/lib/notifications/fcm';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
  }

  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServiceClient();
    const force = request.nextUrl.searchParams.get('force') === 'true';

    const { data: settingsRow, error: settingsError } = await supabase
      .from('settings')
      .select('value_json')
      .eq('key', TUITION_REMINDER_SETTINGS_KEY)
      .maybeSingle();

    if (settingsError) {
      throw new Error(`Không thể tải cài đặt nhắc học phí: ${settingsError.message}`);
    }

    const config = normalizeTuitionReminderConfig(settingsRow?.value_json);
    const now = new Date();
    const decision = shouldRunAutoReminderNow(config, now);

    if (!force && !decision.shouldRun) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: decision.reason,
        currentHourVn: decision.hour,
        configuredHourVn: config.send_hour,
      });
    }

    const todayIso = getCurrentDateOnly(now);
    const cutoffDate = getCronDueDateCutoff(todayIso, config.days_before_due);
    const cooldownSinceIso = new Date(
      now.getTime() - config.cooldown_days * 24 * 60 * 60 * 1000
    ).toISOString();

    const invoices = await fetchAllPages<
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
        .not('status', 'in', '("paid","cancelled","draft","refunded")');

      if (config.invoice_scope === 'overdue_only') {
        query = query.lt('due_date', todayIso);
      } else {
        query = query.lte('due_date', cutoffDate);
      }

      return query.order('id').range(from, to);
    });

    const normalizedInvoices: ReminderInvoiceInput[] = invoices.map((inv) => {
      const studentObj = Array.isArray(inv.student) ? inv.student[0] : inv.student;
      return {
        ...inv,
        student_name: studentObj?.full_name || null,
        student_code: studentObj?.student_code || null,
      };
    });

    const studentIds = Array.from(new Set(normalizedInvoices.map((i) => i.student_id)));
    const classIds = Array.from(
      new Set(normalizedInvoices.map((i) => i.class_id).filter((id): id is string => Boolean(id)))
    );

    const [parentLinksRes, classesRes, recentNotifRes] = await Promise.all([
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
      supabase
        .from('notifications')
        .select('user_id, title')
        .eq('category', 'finance')
        .gte('created_at', cooldownSinceIso),
    ]);

    const classNameById = new Map<string, string>();
    for (const c of classesRes.data || []) {
      classNameById.set(c.id, c.name);
    }

    const built = buildDeduplicatedCronReminders({
      invoices: normalizedInvoices,
      parentLinks: parentLinksRes.data || [],
      classNameById,
      todayIso,
      recentNotifications: (recentNotifRes.data || []) as RecentNotificationKeyInput[],
      daysAhead: config.days_before_due,
      audience: config.audience,
      invoiceScope: config.invoice_scope,
      excludedStudentIds: config.excluded_student_ids,
    });

    let pushSentCount = 0;
    if (built.notifications.length > 0) {
      for (let i = 0; i < built.notifications.length; i += 200) {
        const chunk = built.notifications.slice(i, i + 200);
        const { error } = await supabase.from('notifications').insert(chunk);
        if (error) {
          throw new Error(`Không thể lưu nhắc học phí tự động: ${error.message}`);
        }
      }

      const results = await Promise.allSettled(
        built.notifications.map((item) =>
          sendPushToUsers([item.user_id], {
            title: item.title,
            body: item.message,
            category: item.category,
            link: item.link,
          })
        )
      );
      for (const res of results) {
        if (res.status === 'fulfilled') {
          pushSentCount += res.value.sent;
        }
      }
    }

    // Persist last run metadata so hourly cron never sends duplicate runs on the same day
    const updatedConfig = {
      ...config,
      last_auto_run_date: decision.dateIso,
      last_auto_run_at: now.toISOString(),
      last_auto_sent_count: built.notifications.length,
    };
    const { error: saveError } = await supabase.from('settings').upsert(
      {
        key: TUITION_REMINDER_SETTINGS_KEY,
        value: null,
        value_json: updatedConfig,
        description: 'Cấu hình nhắc học phí tự động',
        category: 'finance',
        is_public: false,
        updated_at: now.toISOString(),
      },
      { onConflict: 'key' }
    );
    if (saveError) {
      console.warn('Could not persist last_auto_run_date for tuition reminders:', saveError);
    }

    return NextResponse.json({
      success: true,
      skipped: false,
      forced: force,
      sentCount: built.notifications.length,
      skippedDuplicateCount: built.skippedDuplicateCount,
      eligibleInvoicesCount: built.eligibleInvoicesCount,
      pushSentCount,
    });
  } catch (error) {
    console.error('Error in GET /api/cron/tuition-reminders:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
