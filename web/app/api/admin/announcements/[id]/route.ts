import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { z } from 'zod';
import { invalidateCache } from '@/lib/cache';

const announcementSchema = z.object({
  title: z.string().min(1, 'Title is required').max(100).optional(),
  content: z.string().optional().nullable(),
  type: z.enum(['info', 'event', 'holiday', 'urgent']).optional(),
  is_published: z.boolean().optional(),
  expires_at: z.string().optional().nullable(),
});

async function checkAnnouncementAccess(request: Request) {
  const auth = await getAuthContext(request, 'announcements.manage');
  if (!auth.profile) {
    return { authorized: false, reason: auth.reason || 'Unauthorized', status: 401 };
  }
  if (!auth.authorized) {
    return { authorized: false, reason: auth.reason || 'Forbidden', status: 403 };
  }
  return { authorized: true, status: 200 };
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { authorized, reason, status } = await checkAnnouncementAccess(request);
    if (!authorized) {
      return NextResponse.json({ error: reason }, { status });
    }

    const { id } = await params;
    const body = await request.json();
    const validatedData = announcementSchema.parse(body);

    const supabase = createServiceClient();

    // Check if it exists
    const { data: existing, error: fetchError } = await supabase
      .from('announcements')
      .select('is_published')
      .eq('id', id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: 'Announcement not found' }, { status: 404 });
    }

    // Determine if we need to update published_at
    const updateData: Record<string, unknown> = {
      ...validatedData,
      updated_at: new Date().toISOString(),
    };

    if (validatedData.is_published === true && !existing.is_published) {
      updateData.published_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('announcements')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await invalidateCache('announcements:');
    return NextResponse.json({ data });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { authorized, reason, status } = await checkAnnouncementAccess(request);
    if (!authorized) {
      return NextResponse.json({ error: reason }, { status });
    }

    const { id } = await params;
    const supabase = createServiceClient();

    const { data: deletedAnnouncement, error } = await supabase
      .from('announcements')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!deletedAnnouncement) {
      return NextResponse.json({ error: 'Announcement not found' }, { status: 404 });
    }

    await invalidateCache('announcements:');
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
