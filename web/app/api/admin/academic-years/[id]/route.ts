import { NextRequest, NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';
import { CACHE_KEYS, invalidateCache } from '@/lib/cache';

/**
 * GET /api/admin/academic-years/[id]
 * Get a single academic year by ID
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'classes.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const { supabase } = await getDataClient(request);
    const { data, error } = await supabase
      .from('academic_years')
      .select('*')
      .eq('id', resolvedParams.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Academic year not found' }, { status: 404 });
      }
      console.error('Error fetching academic year:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in GET /api/admin/academic-years/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/academic-years/[id]
 * Update an academic year
 * Body: { name?, start_date?, end_date?, is_current?, terms? }
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'classes.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const body = await request.json();
    const { name, start_date, end_date, is_current, terms } = body;

    // Validate date range if both dates are provided
    if (start_date && end_date && new Date(end_date) <= new Date(start_date)) {
      return NextResponse.json({ error: 'end_date must be after start_date' }, { status: 400 });
    }

    const { supabase } = await getDataClient(request);

    const { data, error } = await supabase.rpc('update_academic_year_atomic', {
      p_id: resolvedParams.id,
      p_name: name ?? null,
      p_start_date: start_date ?? null,
      p_end_date: end_date ?? null,
      p_is_current: is_current ?? null,
      p_terms: terms ?? null,
    });

    if (error) {
      console.error('Error updating academic year:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Academic year not found' }, { status: 404 });
    }

    await invalidateCache(CACHE_KEYS.ACADEMIC_YEARS_ALL);

    return NextResponse.json(data);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in PATCH /api/admin/academic-years/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/academic-years/[id]
 * Delete an academic year
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext(request, 'classes.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const { supabase } = await getDataClient(request);

    const { data: deleted, error } = await supabase
      .from('academic_years')
      .delete()
      .eq('id', resolvedParams.id)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('Error deleting academic year:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!deleted) {
      return NextResponse.json({ error: 'Academic year not found' }, { status: 404 });
    }

    await invalidateCache(CACHE_KEYS.ACADEMIC_YEARS_ALL);

    return NextResponse.json({ success: true, message: 'Academic year deleted' });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in DELETE /api/admin/academic-years/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
