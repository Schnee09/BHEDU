import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';

const ALLOWED_SEARCH_ROLES = new Set(['super_admin', 'owner', 'admin', 'staff', 'teacher']);

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request, 'students.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.role) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    if (!ALLOWED_SEARCH_ROLES.has(auth.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const canViewClasses = await resolveServerPermission(
      auth.profile.id,
      auth.role,
      'classes.view'
    );
    if (!canViewClasses) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const rawQuery = (searchParams.get('q') || '').trim();
    const query = rawQuery.replace(/[,().%]/g, ' ').trim();

    if (!query || query.length < 2) {
      return NextResponse.json({ students: [], classes: [] });
    }

    // Use service client after strict RBAC authorization so mobile Bearer requests work identically to Web.
    const supabase = createServiceClient();

    const [{ data: students }, { data: classes }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email, student_code, phone')
        .eq('role', 'student')
        .is('deleted_at', null)
        .or(
          `full_name.ilike.%${query}%,email.ilike.%${query}%,student_code.ilike.%${query}%,phone.ilike.%${query}%`
        )
        .limit(10),
      supabase
        .from('classes')
        .select('id, name, grade_level')
        .is('deleted_at', null)
        .ilike('name', `%${query}%`)
        .limit(10),
    ]);

    return NextResponse.json({
      students: students || [],
      classes: classes || [],
    });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
