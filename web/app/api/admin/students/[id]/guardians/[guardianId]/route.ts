/**
 * Individual Guardian API
 * PUT /api/admin/students/[id]/guardians/[guardianId] - Update guardian
 * DELETE /api/admin/students/[id]/guardians/[guardianId] - Delete guardian
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';
import { logger } from '@/lib/logger';
import { canAccessStudent } from '@/lib/auth/classAccess';

interface RouteParams {
  params: Promise<{ id: string; guardianId: string }>;
}

const optionalText = (max: number) => z.string().trim().max(max).nullable();
const guardianUpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  relationship: z
    .enum(['father', 'mother', 'guardian', 'grandparent', 'sibling', 'other'])
    .nullable()
    .optional(),
  phone: optionalText(30).optional(),
  email: z
    .union([z.literal(''), z.email()])
    .nullable()
    .optional(),
  address: optionalText(500).optional(),
  is_primary_contact: z.boolean().optional(),
  is_emergency_contact: z.boolean().optional(),
  occupation: optionalText(200).optional(),
  workplace: optionalText(200).optional(),
  work_phone: optionalText(30).optional(),
  notes: optionalText(1000).optional(),
});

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

    const parsedBody = guardianUpdateSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: 'Dữ liệu cập nhật người giám hộ không hợp lệ' },
        { status: 400 }
      );
    }

    const updateData = parsedBody.data;
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Không có thông tin hợp lệ để cập nhật' }, { status: 400 });
    }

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
      message: 'Đã cập nhật người giám hộ thành công',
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
      message: 'Đã xóa người giám hộ thành công',
    });
  } catch (error) {
    logger.error('Failed to delete guardian:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
