import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { z } from 'zod';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const updateSettingsSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().min(1, 'Key is required'),
        value: z.any().transform((v) => (v === null || v === undefined ? '' : String(v))),
        description: z.string().optional(),
      })
    )
    .min(1, 'Settings must be an array with at least one item'),
});

/**
 * School Settings API
 * GET /api/admin/settings - Get all settings
 * PUT /api/admin/settings - Update settings
 */

export const GET = createGetHandler({ permission: 'system.settings' }, async () => {
  const supabase = createServiceClient();

  const { data: settings, error } = await supabase.from('settings').select('*').order('key');

  if (error) {
    logger.error('Error fetching settings:', error);
    throw new Error(`Failed to fetch settings: ${error.message}`);
  }

  return apiSuccess(settings);
});

export const PUT = createApiHandler(
  {
    permission: 'system.settings',
    bodySchema: updateSettingsSchema,
  },
  async ({ body, user }) => {
    const { settings } = body;

    const supabase = createServiceClient();
    const now = new Date().toISOString();
    const rows = settings.map(({ key, value }) => ({
      key,
      value,
      category:
        key === 'academic_year' || key === 'semester' || key === 'grading_scale'
          ? 'academic'
          : 'school',
      is_public: true,
      updated_at: now,
    }));

    const { error } = await supabase.from('settings').upsert(rows, { onConflict: 'key' });

    if (error) {
      logger.error('Error updating settings batch:', error);
    }

    const results = settings.map(({ key }) =>
      error ? { key, success: false, error: error.message } : { key, success: true }
    );

    // Log activity (optional, non-fatal)
    let auditLogged = false;
    try {
      const { error: auditError } = await supabase.from('audit_logs').insert({
        user_id: user.id,
        user_email: user.email,
        user_role: user.role,
        action: 'UPDATE_SETTINGS',
        resource_type: 'SCHOOL_SETTINGS',
        metadata: { updated_settings: settings.map((s) => s.key) },
      });
      if (auditError) {
        logger.error('Settings updated but audit log creation failed:', auditError);
      } else {
        auditLogged = true;
      }
    } catch (auditError) {
      logger.error('Settings updated but audit log creation failed:', auditError);
    }

    const successCount = results.filter((r) => r.success).length;
    const failedCount = results.length - successCount;

    return apiSuccess(results, {
      message: `Updated ${successCount} settings${failedCount > 0 ? `, ${failedCount} failed` : ''}`,
      audit_logged: auditLogged,
    });
  }
);
