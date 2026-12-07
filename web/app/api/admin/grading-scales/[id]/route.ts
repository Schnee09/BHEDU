import { NextRequest, NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';

/**
 * GET /api/admin/grading-scales/[id]
 * Get a single grading scale by ID
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'grades.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const { supabase } = await getDataClient(request);
    const { data, error } = await supabase
      .from('grading_scales')
      .select('*')
      .eq('id', resolvedParams.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json({ error: 'Grading scale not found' }, { status: 404 });
      }
      console.error('Error fetching grading scale:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in GET /api/admin/grading-scales/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/grading-scales/[id]
 * Update a grading scale
 * Body: { name?, description?, scale?, is_default? }
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'grades.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const body = await request.json();
    const { name, description, scale, is_default } = body;

    // Validate scale array if provided
    if (scale !== undefined) {
      if (!Array.isArray(scale) || scale.length === 0) {
        return NextResponse.json({ error: 'scale must be a non-empty array' }, { status: 400 });
      }

      // Validate each grade entry
      for (const grade of scale) {
        if (!grade.letter || grade.min === undefined || grade.max === undefined) {
          return NextResponse.json(
            { error: 'Each grade must have letter, min, and max properties' },
            { status: 400 }
          );
        }
        if (grade.min < 0 || grade.max > 100 || grade.min > grade.max) {
          return NextResponse.json(
            { error: 'Invalid grade range: min must be 0-100 and less than or equal to max' },
            { status: 400 }
          );
        }
      }
    }

    const { supabase } = await getDataClient(request);

    const { data, error } = await supabase.rpc('update_grading_scale_atomic', {
      p_id: resolvedParams.id,
      p_name: name ?? null,
      p_description: description ?? null,
      p_scale: scale ?? null,
      p_is_default: is_default === undefined ? null : Boolean(is_default),
    });

    if (error) {
      console.error('Error updating grading scale:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Grading scale not found' }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in PATCH /api/admin/grading-scales/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/grading-scales/[id]
 * Delete a grading scale
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext(request, 'grades.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const { supabase } = await getDataClient(request);

    const { data: deletionResult, error } = await supabase.rpc('delete_grading_scale_atomic', {
      p_id: resolvedParams.id,
    });

    if (error) {
      console.error('Error deleting grading scale:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (deletionResult === 'not_found') {
      return NextResponse.json({ error: 'Grading scale not found' }, { status: 404 });
    }
    if (deletionResult === 'default_protected') {
      return NextResponse.json(
        { error: 'Cannot delete the default grading scale. Set another scale as default first.' },
        { status: 400 }
      );
    }
    if (deletionResult !== 'deleted') {
      console.error('Unexpected grading scale deletion result:', deletionResult);
      return NextResponse.json({ error: 'Failed to delete grading scale' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Grading scale deleted' });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error in DELETE /api/admin/grading-scales/[id]:', error);
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
