import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const registerTokenSchema = z.object({
  token: z.string().trim().min(10, 'Device token không hợp lệ').max(4096),
  platform: z.enum(['android', 'ios', 'web']),
  device_name: z.string().trim().max(120).optional(),
  app_version: z.string().trim().max(40).optional(),
});

const deleteTokenSchema = z.object({
  token: z.string().trim().min(10).max(4096).optional(),
});

function isMissingDeviceTokensTableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const msg = (error.message || '').toLowerCase();
  return msg.includes('user_device_tokens') && msg.includes('does not exist');
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = registerTokenSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu thiết bị không hợp lệ', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const serviceSupabase = createServiceClient();

    const { error } = await serviceSupabase.from('user_device_tokens').upsert(
      {
        user_id: auth.profile.id,
        token: parsed.data.token,
        platform: parsed.data.platform,
        device_name: parsed.data.device_name || null,
        app_version: parsed.data.app_version || null,
        is_active: true,
        last_seen_at: now,
        updated_at: now,
      },
      { onConflict: 'user_id,token' }
    );

    if (error) {
      if (isMissingDeviceTokensTableError(error)) {
        return NextResponse.json({
          success: true,
          registered: false,
          pendingMigration: true,
        });
      }
      console.error('Error registering device token:', error);
      return NextResponse.json({ error: 'Không thể lưu mã thiết bị' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      registered: true,
      pendingMigration: false,
    });
  } catch (error) {
    console.error('Error in POST /api/notifications/device-token:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const rawText = await request.text().catch(() => '');
    let token: string | undefined;
    if (rawText.trim().length > 0) {
      let jsonBody: unknown;
      try {
        jsonBody = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: 'JSON không hợp lệ' }, { status: 400 });
      }
      const parsed = deleteTokenSchema.safeParse(jsonBody);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Dữ liệu hủy đăng ký không hợp lệ', details: parsed.error.format() },
          { status: 400 }
        );
      }
      token = parsed.data.token;
    }

    const serviceSupabase = createServiceClient();
    let query = serviceSupabase
      .from('user_device_tokens')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('user_id', auth.profile.id);

    if (token) {
      query = query.eq('token', token);
    }

    const { error } = await query;
    if (error) {
      if (isMissingDeviceTokensTableError(error)) {
        return NextResponse.json({
          success: true,
          registered: false,
          pendingMigration: true,
        });
      }
      console.error('Error deactivating device token:', error);
      return NextResponse.json({ error: 'Không thể hủy mã thiết bị' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in DELETE /api/notifications/device-token:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
