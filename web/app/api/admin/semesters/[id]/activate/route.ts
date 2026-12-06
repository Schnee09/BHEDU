/**
 * Admin Semester Activation API
 * POST /api/admin/semesters/[id]/activate - Activate a semester
 */

import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { logger } from '@/lib/logger';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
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

    const { data: semester, error: activateError } = await supabase.rpc(
      'activate_semester_atomic',
      { p_id: id }
    );

    if (activateError) {
      logger.error('Error activating semester:', activateError);
      return NextResponse.json({ error: 'Failed to activate semester' }, { status: 500 });
    }
    if (!semester) {
      return NextResponse.json({ error: 'Semester not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      semester,
      message: 'Semester activated successfully',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error in POST /api/admin/semesters/[id]/activate:', error);
    return NextResponse.json(
      { error: 'Internal server error', details: errorMessage },
      { status: 500 }
    );
  }
}
