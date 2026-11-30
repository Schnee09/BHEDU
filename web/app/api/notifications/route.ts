import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const serviceSupabase = createServiceClient();
    const profileId = auth.profile.id;
    const authUserId = auth.user.id;

    const { searchParams } = new URL(request.url);
    const parsedLimit = Number(searchParams.get('limit') || '20');
    const parsedPage = Number(searchParams.get('page') || '1');
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(100, Math.max(1, Math.floor(parsedLimit)))
      : 20;
    const page = Number.isFinite(parsedPage) ? Math.max(1, Math.floor(parsedPage)) : 1;
    const isRead = searchParams.get('is_read');
    const offset = (page - 1) * limit;

    let query = serviceSupabase
      .from('notifications')
      .select('*', { count: 'exact' })
      .or(`user_id.eq.${profileId},user_id.eq.${authUserId}`)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (isRead !== null && isRead !== undefined) {
      query = query.eq('is_read', isRead === 'true');
    }

    const { data, count, error } = await query;

    if (error) {
      console.error('Error fetching notifications:', error);
      return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      notifications: data || [],
      pagination: {
        page,
        limit,
        total: count || 0,
        pages: Math.ceil((count || 0) / limit),
      },
    });
  } catch (error) {
    console.error('Error in GET /api/notifications:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      {
        status: 500,
      }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const serviceSupabase = createServiceClient();
    const profileId = auth.profile.id;
    const authUserId = auth.user.id;

    // Mark all as read for user
    const { error } = await serviceSupabase
      .from('notifications')
      .update({ is_read: true })
      .or(`user_id.eq.${profileId},user_id.eq.${authUserId}`)
      .eq('is_read', false);

    if (error) {
      console.error('Error updating notifications:', error);
      return NextResponse.json(
        {
          error: 'Failed to update notifications',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in PATCH /api/notifications:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      {
        status: 500,
      }
    );
  }
}
