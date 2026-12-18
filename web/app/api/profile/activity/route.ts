import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';
import { getAuthContext } from '@/lib/auth/guard';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Not authenticated' }, { status: 401 });
    }
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const serviceSupabase = createServiceClient();
    const profileId = auth.profile.id;
    const userEmail = auth.user.email;

    // 2. Query audit logs matching profileId or email
    let query = serviceSupabase
      .from('audit_logs')
      .select('id, action, resource_type, created_at, new_data')
      .order('created_at', { ascending: false })
      .limit(10);

    if (userEmail) {
      const safeProfileId = JSON.stringify(String(profileId));
      const safeUserEmail = JSON.stringify(String(userEmail));
      query = query.or(`user_id.eq.${safeProfileId},user_email.eq.${safeUserEmail}`);
    } else {
      query = query.eq('user_id', profileId);
    }

    const { data: logs, error } = await query;

    if (error) {
      logger.error('Failed to fetch profile activities from database', {
        error,
        userId: auth.user.id,
      });
      return NextResponse.json({ error: 'Failed to load profile activities' }, { status: 500 });
    }

    return NextResponse.json({ data: logs || [] });
  } catch (err: any) {
    logger.error('Unexpected error in GET /api/profile/activity', err);
    return NextResponse.json({ error: 'Failed to load profile activities' }, { status: 500 });
  }
}
