/**
 * Guardians Management API
 * GET /api/admin/students/[id]/guardians - List guardians for a student
 * POST /api/admin/students/[id]/guardians - Add a guardian
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';
import { logger } from '@/lib/logger';
import { canAccessStudent } from '@/lib/auth/classAccess';
import { createGuardianPayloadSchema } from '@/lib/schemas/guardianPayload';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await getAuthContext(req, 'students.view');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const { supabase } = await getDataClient(req);
    if (
      !auth.role ||
      !(await canAccessStudent(supabase, { id: auth.profile.id, role: auth.role }, id))
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data: student, error: studentError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', id)
      .eq('role', 'student')
      .maybeSingle();

    if (studentError) {
      logger.error('Failed to verify student before listing guardians:', studentError);
      return NextResponse.json({ error: 'Failed to verify student' }, { status: 500 });
    }
    if (!student) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const [linksResult, guardiansResult] = await Promise.all([
      supabase
        .from('parent_student_links')
        .select(
          `
        id,
        relationship,
        status,
        notes,
        created_at,
        parent_id,
        parent:profiles!parent_student_links_parent_id_fkey (
          id,
          full_name,
          email,
          phone,
          address,
          occupation
        )
      `
        )
        .eq('student_id', id)
        .neq('status', 'revoked'),
      supabase
        .from('guardians')
        .select('*')
        .eq('student_id', id)
        .order('is_primary_contact', { ascending: false })
        .order('created_at', { ascending: false }),
    ]);

    const { data: links, error: linkError } = linksResult;
    const { data: guardians, error: guardianError } = guardiansResult;

    if (linkError) {
      logger.warn('Failed to fetch parent links; continuing with guardian records', {
        error: linkError.message,
        studentId: id,
      });
    }

    if (guardianError) {
      logger.warn('Failed to fetch guardians table; continuing with parent links', {
        error: guardianError.message,
        studentId: id,
      });
    }

    if (linkError && guardianError) {
      logger.error('Failed to fetch both parent links and guardians:', {
        linkError: linkError.message,
        guardianError: guardianError.message,
      });
      return NextResponse.json(
        { success: false, error: 'Không thể tải thông tin người giám hộ' },
        { status: 500 }
      );
    }

    const mappedLinks = (!linkError && links ? links : []).map((link: any) => ({
      id: link.id,
      student_id: id,
      parent_id: link.parent_id,
      source: 'parent_link' as const,
      link_status: link.status as 'pending' | 'approved' | 'rejected' | 'revoked',
      name: link.parent?.full_name || 'Phụ huynh',
      relationship: link.relationship || 'guardian',
      phone: link.parent?.phone || null,
      email: link.parent?.email || null,
      address: link.parent?.address || null,
      is_primary_contact: link.status === 'approved',
      is_emergency_contact: link.status === 'approved',
      occupation: link.parent?.occupation || null,
      workplace: null,
      work_phone: null,
      notes: link.notes || null,
      created_at: link.created_at,
      updated_at: link.created_at,
    }));

    const mappedGuardians = (!guardianError && guardians ? guardians : []).map((g: any) => ({
      ...g,
      source: 'guardian' as const,
    }));

    return NextResponse.json({ success: true, data: [...mappedLinks, ...mappedGuardians] });
  } catch (error) {
    logger.error('Failed to fetch guardians:', error);
    return NextResponse.json(
      { success: false, error: 'Không thể tải thông tin người giám hộ' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await getAuthContext(req, 'students.edit');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const { supabase } = await getDataClient(req);
    if (
      !auth.role ||
      !(await canAccessStudent(supabase, { id: auth.profile.id, role: auth.role }, id))
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const body = await req.json();
    const parsedBody = createGuardianPayloadSchema.safeParse(body);
    if (!parsedBody.success) {
      return NextResponse.json({ error: 'Dữ liệu người giám hộ không hợp lệ' }, { status: 400 });
    }
    const guardian = parsedBody.data;

    const { data: student, error: studentError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', id)
      .eq('role', 'student')
      .maybeSingle();

    if (studentError) {
      logger.error('Failed to verify student before creating guardian:', studentError);
      return NextResponse.json({ error: 'Failed to verify student' }, { status: 500 });
    }
    if (!student) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const { data: newGuardian, error: insertError } = await supabase.rpc('create_guardian_atomic', {
      p_student_id: id,
      p_name: guardian.name,
      p_relationship: guardian.relationship || 'guardian',
      p_phone: guardian.phone || null,
      p_email: guardian.email || null,
      p_address: guardian.address || null,
      p_is_primary_contact: guardian.is_primary_contact ?? false,
      p_is_emergency_contact: guardian.is_emergency_contact ?? false,
      p_occupation: guardian.occupation || null,
      p_workplace: guardian.workplace || null,
      p_work_phone: guardian.work_phone || null,
      p_notes: guardian.notes || null,
    });

    if (insertError) {
      logger.error('Failed to persist guardian:', { error: insertError.message });
      return NextResponse.json(
        {
          success: false,
          error: 'Không thể lưu thông tin người giám hộ. Vui lòng thử lại.',
        },
        { status: 500 }
      );
    }
    if (!newGuardian) {
      logger.error('Guardian creation returned no record');
      return NextResponse.json({ error: 'Failed to persist guardian' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: newGuardian,
      message: 'Đã thêm người giám hộ thành công',
    });
  } catch (error) {
    logger.error('Failed to create guardian:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
