/**
 * Admin Semester Detail API
 * PUT /api/admin/semesters/[id] - Update semester (full or partial)
 * PATCH /api/admin/semesters/[id] - Update semester (partial)
 * DELETE /api/admin/semesters/[id] - Delete semester
 */

import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { logger } from '@/lib/logger';

async function handleUpdate(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await getAuthContext(request, 'classes.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);
    const body = await request.json();
    const { name, code, start_date, end_date, is_active } = body;

    if ([name, code, start_date, end_date, is_active].every((value) => value === undefined)) {
      return NextResponse.json({ error: 'No fields provided to update' }, { status: 400 });
    }

    const { data: semester, error } = await supabase.rpc('update_semester_atomic', {
      p_id: id,
      p_name: name ?? null,
      p_code: code ?? null,
      p_start_date: start_date ?? null,
      p_end_date: end_date ?? null,
      p_is_active: is_active === undefined ? null : Boolean(is_active),
    });

    if (error) {
      logger.error('Error updating semester:', error);
      return NextResponse.json(
        { error: 'Failed to update semester', details: error.message },
        { status: 500 }
      );
    }
    if (!semester) {
      return NextResponse.json({ error: 'Semester not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      semester,
      message: 'Semester updated successfully',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error in PUT/PATCH /api/admin/semesters/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error', details: errorMessage },
      { status: 500 }
    );
  }
}

export const PUT = handleUpdate;
export const PATCH = handleUpdate;

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await getAuthContext(request, 'classes.manage');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);

    const { data: deletedSemester, error } = await supabase
      .from('semesters')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) {
      logger.error('Error deleting semester:', error);
      return NextResponse.json(
        { error: 'Failed to delete semester', details: error.message },
        { status: 500 }
      );
    }
    if (!deletedSemester) {
      return NextResponse.json({ error: 'Semester not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: 'Semester deleted successfully',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error in DELETE /api/admin/semesters/[id]:', error);
    return NextResponse.json(
      { error: 'Internal server error', details: errorMessage },
      { status: 500 }
    );
  }
}
