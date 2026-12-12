/**
 * Student Status Workflow (admin)
 * PATCH /api/admin/students/[id]/status
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { logger } from '@/lib/logger';
import { canAccessStudent } from '@/lib/auth/classAccess';

interface RouteParams {
  params: Promise<{ id: string }>;
}

const allowedStatuses = ['active', 'inactive', 'graduated', 'suspended'] as const;
type StudentStatus = (typeof allowedStatuses)[number];
const MAX_REASON_LENGTH = 500;

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await getAuthContext(req, 'students.edit');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const status = body?.status as StudentStatus | undefined;
    if (body.reason !== undefined && body.reason !== null && typeof body.reason !== 'string') {
      return NextResponse.json({ error: 'Reason must be a string' }, { status: 400 });
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : undefined;
    if (reason && reason.length > MAX_REASON_LENGTH) {
      return NextResponse.json(
        { error: `Reason must not exceed ${MAX_REASON_LENGTH} characters` },
        { status: 400 }
      );
    }

    if (!status || !allowedStatuses.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status. Allowed: ${allowedStatuses.join(', ')}` },
        { status: 400 }
      );
    }

    const { supabase } = await getDataClient(req);
    if (
      !auth.role ||
      !(await canAccessStudent(supabase, { id: auth.profile.id, role: auth.role }, id))
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Validate student exists
    const { data: existing, error: existingError } = await supabase
      .from('profiles')
      .select('id, role, status, full_name')
      .eq('id', id)
      .maybeSingle();

    if (existingError) {
      logger.error('Failed to load student before status update', {
        error: existingError.message,
        studentId: id,
      });
      return NextResponse.json({ error: 'Failed to load student' }, { status: 500 });
    }

    if (!existing || existing.role !== 'student') {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const { data: updated, error } = await supabase
      .from('profiles')
      .update({ status })
      .eq('id', id)
      .select('id, status')
      .single();

    if (error) {
      logger.error('Failed to update student status', { error: error.message, studentId: id });
      return NextResponse.json(
        { error: error.message || 'Failed to update status' },
        { status: 500 }
      );
    }

    const { error: auditError } = await supabase.from('audit_logs').insert({
      actor_id: auth.profile.id,
      action: 'update',
      resource_type: 'student',
      resource_id: id,
      details: { previous_status: existing.status, new_status: status, reason: reason || null },
    });

    if (auditError) {
      logger.error('Failed to record student status audit log', {
        error: auditError.message,
        studentId: id,
      });
    }

    return NextResponse.json({ success: true, data: updated, audit_logged: !auditError });
  } catch (err) {
    logger.error('Failed to update student status', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
