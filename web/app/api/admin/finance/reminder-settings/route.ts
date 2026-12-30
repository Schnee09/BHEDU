/**
 * Tuition Reminder Settings API
 * GET /api/admin/finance/reminder-settings
 * PUT /api/admin/finance/reminder-settings
 */

import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';
import {
  normalizeTuitionReminderConfig,
  TUITION_REMINDER_SETTINGS_KEY,
  tuitionReminderConfigUpdateSchema,
  type TuitionReminderConfig,
} from '@/lib/finance/reminderSettings';

export const dynamic = 'force-dynamic';

interface ExcludedStudentItem {
  id: string;
  full_name: string;
  student_code: string | null;
}

async function fetchExcludedStudents(
  supabase: ReturnType<typeof createServiceClient>,
  studentIds: string[]
): Promise<ExcludedStudentItem[]> {
  if (studentIds.length === 0) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, student_code')
    .in('id', studentIds);

  if (error) {
    logger.warn('Could not resolve excluded students for tuition reminder settings:', {
      error: error.message,
    });
    return [];
  }

  return (data || []).map((row) => ({
    id: row.id,
    full_name: row.full_name || 'Học sinh',
    student_code: row.student_code || null,
  }));
}

export const GET = createGetHandler({ permission: 'finance.manage' }, async () => {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('settings')
    .select('value_json')
    .eq('key', TUITION_REMINDER_SETTINGS_KEY)
    .maybeSingle();

  if (error) {
    logger.error('Error fetching tuition reminder settings:', error);
    throw new Error(`Không thể tải cài đặt nhắc học phí: ${error.message}`);
  }

  const config = normalizeTuitionReminderConfig(data?.value_json);
  const excludedStudents = await fetchExcludedStudents(supabase, config.excluded_student_ids);

  return apiSuccess({
    config,
    excluded_students: excludedStudents,
    cronSecretConfigured: Boolean(process.env.CRON_SECRET),
  });
});

export const PUT = createApiHandler(
  {
    permission: 'finance.manage',
    bodySchema: tuitionReminderConfigUpdateSchema,
  },
  async ({ body, user }) => {
    const supabase = createServiceClient();

    const { data: existingRow, error: readError } = await supabase
      .from('settings')
      .select('value_json')
      .eq('key', TUITION_REMINDER_SETTINGS_KEY)
      .maybeSingle();

    if (readError) {
      logger.error('Error reading existing tuition reminder settings:', readError);
      throw new Error(`Không thể đọc cài đặt nhắc học phí hiện tại: ${readError.message}`);
    }

    const previous = normalizeTuitionReminderConfig(existingRow?.value_json);
    const mergedConfig: TuitionReminderConfig = {
      ...body,
      last_auto_run_date: previous.last_auto_run_date ?? null,
      last_auto_run_at: previous.last_auto_run_at ?? null,
      last_auto_sent_count: previous.last_auto_sent_count ?? 0,
    };

    const { error: upsertError } = await supabase.from('settings').upsert(
      {
        key: TUITION_REMINDER_SETTINGS_KEY,
        value: null,
        value_json: mergedConfig,
        description: 'Cấu hình nhắc học phí tự động',
        category: 'finance',
        is_public: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );

    if (upsertError) {
      logger.error('Error saving tuition reminder settings:', upsertError);
      throw new Error(`Không thể lưu cài đặt nhắc học phí: ${upsertError.message}`);
    }

    // Best-effort audit log
    try {
      await supabase.from('audit_logs').insert({
        user_id: user.id,
        user_email: user.email,
        user_role: user.role,
        action: 'UPDATE_TUITION_REMINDER_SETTINGS',
        resource_type: 'FINANCE_SETTINGS',
        metadata: {
          enabled: mergedConfig.enabled,
          send_hour: mergedConfig.send_hour,
          schedule_mode: mergedConfig.schedule_mode,
          audience: mergedConfig.audience,
          invoice_scope: mergedConfig.invoice_scope,
          excluded_count: mergedConfig.excluded_student_ids.length,
        },
      });
    } catch (auditError) {
      logger.warn('Tuition reminder settings saved but audit log failed:', {
        error: auditError instanceof Error ? auditError.message : String(auditError),
      });
    }

    const excludedStudents = await fetchExcludedStudents(
      supabase,
      mergedConfig.excluded_student_ids
    );

    return apiSuccess({
      config: mergedConfig,
      excluded_students: excludedStudents,
      cronSecretConfigured: Boolean(process.env.CRON_SECRET),
    });
  }
);
