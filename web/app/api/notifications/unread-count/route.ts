import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';

// Force dynamic evaluation for auth-scoped route
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json(
        { error: auth.reason || 'Unauthorized' },
        {
          status: 401,
        }
      );
    }
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const serviceSupabase = createServiceClient();
    const profileId = auth.profile.id;
    const authUserId = auth.user.id;

    const { count, error } = await serviceSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .or(`user_id.eq.${profileId},user_id.eq.${authUserId}`)
      .eq('is_read', false);

    if (error) {
      console.error('Error counting notifications:', error);
      return NextResponse.json({ error: 'Failed to count notifications' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      count: count || 0,
    });
  } catch (error) {
    console.error('Error in GET /api/notifications/unread-count:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      {
        status: 500,
      }
    );
  }
}
