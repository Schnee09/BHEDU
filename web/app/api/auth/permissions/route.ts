/**
 * Current User Effective Permission Overrides API
 * GET /api/auth/permissions
 *
 * Reads role defaults, role overrides, and user overrides on the server so
 * client components do not trigger direct PostgREST 403 errors on restricted tables.
 */

import { apiSuccess, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export const GET = createGetHandler({}, async ({ user }) => {
  if (user.role === 'super_admin') {
    return apiSuccess({ granted: [], denied: [] });
  }

  const supabase = createServiceClient();

  const [roleDefaultsRes, roleOverridesRes, userRes] = await Promise.all([
    supabase.from('role_permissions').select('permission_code').eq('role', user.role),
    supabase
      .from('role_permission_overrides')
      .select('permission_code, is_denied')
      .eq('role', user.role),
    supabase
      .from('user_permissions')
      .select('permission_code, is_denied, expires_at')
      .eq('user_id', user.id),
  ]);

  const now = new Date();
  const granted = new Set<string>();
  const denied = new Set<string>();

  for (const row of roleDefaultsRes.data || []) {
    if (row.permission_code) granted.add(row.permission_code);
  }

  for (const row of roleOverridesRes.data || []) {
    if (!row.permission_code) continue;
    if (row.is_denied) {
      denied.add(row.permission_code);
    } else {
      granted.add(row.permission_code);
    }
  }

  for (const row of userRes.data || []) {
    if (!row.permission_code) continue;
    if (row.expires_at && new Date(row.expires_at) <= now) continue;
    if (row.is_denied) {
      denied.add(row.permission_code);
      granted.delete(row.permission_code);
    } else {
      granted.add(row.permission_code);
      denied.delete(row.permission_code);
    }
  }

  return apiSuccess({
    granted: Array.from(granted),
    denied: Array.from(denied),
  });
});
