import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { parseBoundedInteger } from '@/lib/api/queryParams';
import { CACHE_TTL, cached } from '@/lib/cache';

// Public endpoint — no auth required
// Returns the latest published announcements for the landing page
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInteger(searchParams.get('limit'), { defaultValue: 3, max: 10 });

    const data = await cached(
      `announcements:public:${limit}`,
      async () => {
        const supabase = createServiceClient();

        const { data: rows, error } = await supabase
          .from('announcements')
          .select('id, title, content, type, published_at')
          .eq('is_published', true)
          .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString())
          .order('published_at', { ascending: false })
          .limit(limit);

        if (error) {
          console.error('[Announcements] DB error:', error.message);
          throw new Error(error.message);
        }

        return rows || [];
      },
      { ttl: CACHE_TTL.SHORT }
    );

    return NextResponse.json({ data });
  } catch (err) {
    console.error('[Announcements] Unexpected error:', err);
    return NextResponse.json({ error: 'Failed to load announcements' }, { status: 500 });
  }
}
