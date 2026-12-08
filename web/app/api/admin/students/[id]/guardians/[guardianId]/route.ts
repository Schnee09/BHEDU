/**
 * Individual Guardian API
 * PUT /api/admin/students/[id]/guardians/[guardianId] - Update guardian
 * DELETE /api/admin/students/[id]/guardians/[guardianId] - Delete guardian
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';
import { logger } from '@/lib/logger';
import { canAccessStudent } from '@/lib/auth/classAccess';

interface RouteParams {
  params: Promise<{ id: string; guardianId: string }>;
}

export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await getAuthContext(req, 'students.edit');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id, guardianId } = await params;
    const { supabase } = await getDataClient(req);
    if (
      !auth.role ||
      !(await canAccessStudent(supabase, { id: auth.profile.id, role: auth.role }, id))
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const body = await req.json();

    // Verify guardian exists and belongs to student
    const { data: existingGuardian, error: guardianError } = await supabase
      .from('guardians')
      .select('id, student_id')
      .eq('id', guardianId)
      .eq('student_id', id)
      .maybeSingle();

    if (guardianError) {
      logger.error('Failed to fetch guardian for update:', guardianError);
      return NextResponse.json(
        { error: guardianError.message || 'Failed to fetch guardian' },
        { status: 500 }
      );
    }
    if (!existingGuardian) {
      return NextResponse.json({ error: 'Guardian not found' }, { status: 404 });
    }

    // Build update object
    const updateData: Record<string, unknown> = {};
    const allowedFields = [
      'name',
      'relationship',
      'phone',
      'email',
      'address',
      'is_primary_contact',
      'is_emergency_contact',
      'occupation',
      'workplace',
      'work_phone',
      'notes',
    ];

    allowedFields.forEach((field) => {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    });
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    // Update guardian
    const { data: updatedGuardian, error: updateError } = await supabase.rpc(
      'update_guardian_atomic',
      {
        p_id: guardianId,
        p_student_id: id,
        p_updates: updateData,
      }
    );

    if (updateError) {
      logger.error('Failed to update guardian:', updateError);
      return NextResponse.json(
        { error: updateError.message || 'Failed to update guardian' },
        { status: 500 }
      );
    }
    if (!updatedGuardian) {
      return NextResponse.json({ error: 'Guardian not found' }, { status: 404 });
    }

    // Log audit trail
    const { error: auditError } = await supabase.from('audit_logs').insert({
      actor_id: auth.profile.id,
      action: 'update',
      resource_type: 'guardian',
      resource_id: guardianId,
      details: { student_id: id, updated_fields: Object.keys(updateData) },
    });
    if (auditError) {
      logger.error('Guardian updated but audit log creation failed:', auditError);
    }

    logger.info('Guardian updated successfully', {
      guardianId,
      studentId: id,
      userId: auth.profile.id,
    });

    return NextResponse.json({
      success: true,
      data: updatedGuardian,
      message: 'Guardian updated successfully',
    });
  } catch (error) {
    logger.error('Failed to update guardian:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await getAuthContext(req, 'students.edit');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id, guardianId } = await params;
    const { supabase } = await getDataClient(req);
    if (
      !auth.role ||
      !(await canAccessStudent(supabase, { id: auth.profile.id, role: auth.role }, id))
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Verify guardian exists and belongs to student
    const { data: existingGuardian, error: guardianError } = await supabase
      .from('guardians')
      .select('id, student_id, name')
      .eq('id', guardianId)
      .eq('student_id', id)
      .maybeSingle();

    if (guardianError) {
      logger.error('Failed to fetch guardian for deletion:', guardianError);
      return NextResponse.json(
        { error: guardianError.message || 'Failed to fetch guardian' },
        { status: 500 }
      );
    }
    if (!existingGuardian) {
      return NextResponse.json({ error: 'Guardian not found' }, { status: 404 });
    }

    // Delete guardian
    const { data: deletedGuardian, error: deleteError } = await supabase
      .from('guardians')
      .delete()
      .eq('id', guardianId)
      .eq('student_id', id)
      .select('id')
      .maybeSingle();

    if (deleteError) {
      logger.error('Failed to delete guardian:', deleteError);
      return NextResponse.json(
        { error: deleteError.message || 'Failed to delete guardian' },
        { status: 500 }
      );
    }
    if (!deletedGuardian) {
      return NextResponse.json({ error: 'Guardian not found' }, { status: 404 });
    }

    // Log audit trail
    const { error: auditError } = await supabase.from('audit_logs').insert({
      actor_id: auth.profile.id,
      action: 'delete',
      resource_type: 'guardian',
      resource_id: guardianId,
      details: {
        student_id: id,
        guardian_name: existingGuardian.name,
      },
    });
    if (auditError) {
      logger.error('Guardian deleted but audit log creation failed:', auditError);
    }

    logger.info('Guardian deleted successfully', {
      guardianId,
      studentId: id,
      userId: auth.profile.id,
    });

    return NextResponse.json({
      success: true,
      message: 'Guardian deleted successfully',
    });
  } catch (error) {
    logger.error('Failed to delete guardian:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
