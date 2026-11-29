import { NextRequest, NextResponse } from 'next/server';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';

// Force dynamic evaluation for auth-scoped route
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClientFromRequest(request);

    // Get current user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        {
          status: 401,
        }
      );
    }

    const serviceSupabase = createServiceClient();
    let { data: profile } = await serviceSupabase
      .from('profiles')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!profile && user.email) {
      const byEmail = await serviceSupabase
        .from('profiles')
        .select('id')
        .eq('email', user.email)
        .maybeSingle();
      profile = byEmail.data;
    }

    const profileId = profile?.id || user.id;

    const { count, error } = await serviceSupabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .or(`user_id.eq.${profileId},user_id.eq.${user.id}`)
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
