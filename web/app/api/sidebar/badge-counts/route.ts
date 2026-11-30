import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { getAuthContext } from '@/lib/auth/guard';

/**
 * GET /api/sidebar/badge-counts
 *
 * Consolidated endpoint that returns all sidebar badge counts in a single
 * request. Replaces 3 separate API calls the Sidebar was making.
 */
// Force dynamic evaluation to prevent static optimization / 404 in Next.js
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.role || !auth.user) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const serviceClient = createServiceClient();
    const profileId = auth.profile.id;
    const authUserId = auth.user.id;
    const canApproveParentLinks = await resolveServerPermission(
      profileId,
      auth.role,
      'parent_links.approve'
    );

    // Run actionable badge queries in parallel for minimum latency
    const [notificationsResult, parentLinksResult] = await Promise.allSettled([
      // 1. Unread notifications count
      serviceClient
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .or(`user_id.eq.${profileId},user_id.eq.${authUserId}`)
        .eq('is_read', false),

      // 2. Pending parent links for users with the effective approval permission.
      canApproveParentLinks
        ? serviceClient
            .from('parent_student_links')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending')
        : Promise.resolve({ count: 0, error: null }),
    ]);

    const counts: Record<string, number> = {};

    if (notificationsResult.status === 'fulfilled' && !notificationsResult.value.error) {
      counts.notifications = notificationsResult.value.count ?? 0;
    }

    if (parentLinksResult.status === 'fulfilled' && !parentLinksResult.value.error) {
      counts.pendingParentLinks = parentLinksResult.value.count ?? 0;
    }

    return NextResponse.json({ success: true, counts });
  } catch (error) {
    console.error('Error in GET /api/sidebar/badge-counts:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
