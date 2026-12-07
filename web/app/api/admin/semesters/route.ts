/**
 * Admin Semesters API
 * GET /api/admin/semesters - Fetch all semesters (with active status)
 * POST /api/admin/semesters - Create a new semester
 */

import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { logger } from '@/lib/logger';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request, 'classes.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { supabase } = await getDataClient(request);

    const { data: semesters, error } = await supabase
      .from('semesters')
      .select('*')
      .order('start_date', { ascending: false });

    if (error) {
      logger.error('Error fetching admin semesters:', error);
      return NextResponse.json(
        { error: 'Failed to fetch semesters', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      semesters: semesters || [],
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error in GET /api/admin/semesters:', error);
    return NextResponse.json(
      { error: 'Internal server error', details: errorMessage },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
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

    // Validation
    if (!name || !code || !start_date || !end_date) {
      return NextResponse.json(
        {
          error: 'Missing required fields: name, code, start_date, end_date',
        },
        { status: 400 }
      );
    }

    const { data: semester, error } = await supabase.rpc('create_semester_atomic', {
      p_name: name,
      p_code: code,
      p_start_date: start_date,
      p_end_date: end_date,
      p_is_active: !!is_active,
    });

    if (error) {
      logger.error('Error creating semester:', error);
      return NextResponse.json(
        { error: 'Failed to create semester', details: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      semester,
      message: 'Semester created successfully',
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Error in POST /api/admin/semesters:', error);
    return NextResponse.json(
      { error: 'Internal server error', details: errorMessage },
      { status: 500 }
    );
  }
}
