import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { sendPushToUsers } from '@/lib/notifications/fcm';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = new Set(['admin', 'owner', 'super_admin']);

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !ADMIN_ROLES.has(auth.role || '')) {
      return NextResponse.json(
        { error: 'Chỉ quản trị viên mới có quyền gửi thử thông báo Push' },
        { status: 403 }
      );
    }

    const title = 'Kiểm tra thông báo BH-EDU';
    const message = 'Kết nối thông báo đẩy Firebase (FCM) đang hoạt động bình thường.';
    const serviceSupabase = createServiceClient();

    await serviceSupabase.from('notifications').insert({
      user_id: auth.profile.id,
      title,
      message,
      type: 'success',
      category: 'system',
      link: '/settings',
      is_read: false,
    });

    const push = await sendPushToUsers([auth.profile.id], {
      title,
      body: message,
      category: 'system',
      link: '/settings',
    });

    return NextResponse.json({ success: true, push });
  } catch (error) {
    console.error('Error in POST /api/notifications/test-push:', error);
    return NextResponse.json({ error: 'Không thể gửi thử thông báo Push' }, { status: 500 });
  }
}
