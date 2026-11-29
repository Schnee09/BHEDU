import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request, 'students.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.role) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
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
    const query = searchParams.get('q');

    if (!query || query.length < 2) {
      return NextResponse.json({ students: [], classes: [] });
    }

    const supabase = await createClient();

    // Search students
    const { data: students } = await supabase
      .from('students')
      .select('id, full_name, email')
      .or(`full_name.ilike.%${query}%,email.ilike.%${query}%`)
      .limit(10);

    // Search classes
    const { data: classes } = await supabase
      .from('classes')
      .select('id, name, grade_level')
      .or(`name.ilike.%${query}%`)
      .limit(10);

    return NextResponse.json({
      students: students || [],
      classes: classes || [],
    });
  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
