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

    const { data: links, error: linkError } = await supabase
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
      .eq('student_id', id);

    if (!linkError && links && links.length > 0) {
      const mapped = links.map((link: any) => ({
        id: link.id,
        student_id: id,
        name: link.parent?.full_name || 'Phụ huynh',
        relationship: link.relationship || 'guardian',
        phone: link.parent?.phone || null,
        email: link.parent?.email || null,
        address: link.parent?.address || null,
        is_primary_contact: true,
        is_emergency_contact: true,
        occupation: link.parent?.occupation || null,
        workplace: null,
        work_phone: null,
        notes: link.notes || null,
        created_at: link.created_at,
        updated_at: link.created_at,
      }));
      return NextResponse.json({ success: true, data: mapped });
    }

    if (linkError) {
      logger.warn('Failed to fetch parent links; using guardian records as fallback', {
        error: linkError.message,
        studentId: id,
      });
    }

    const { data: guardians, error: guardianError } = await supabase
      .from('guardians')
      .select('*')
      .eq('student_id', id)
      .order('is_primary_contact', { ascending: false })
      .order('created_at', { ascending: false });

    if (!guardianError && guardians) {
      return NextResponse.json({ success: true, data: guardians });
    }

    logger.error('Failed to fetch guardians table:', { error: guardianError?.message });
    return NextResponse.json(
      { success: false, error: 'Không thể tải thông tin người giám hộ' },
      { status: 500 }
    );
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
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Dữ liệu người giám hộ không hợp lệ' }, { status: 400 });
    }

    if (typeof body.name !== 'string' || !body.name.trim()) {
      return NextResponse.json(
        { error: 'Tên người giám hộ hoặc phụ huynh là bắt buộc' },
        { status: 400 }
      );
    }

    const guardianName = body.name.trim();
    if (guardianName.length > 200) {
      return NextResponse.json(
        { error: 'Tên người giám hộ không được vượt quá 200 ký tự' },
        { status: 400 }
      );
    }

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
      p_name: guardianName,
      p_relationship: body.relationship || 'guardian',
      p_phone: body.phone || null,
      p_email: body.email || null,
      p_address: body.address || null,
      p_is_primary_contact: Boolean(body.is_primary_contact),
      p_is_emergency_contact: Boolean(body.is_emergency_contact),
      p_occupation: body.occupation || null,
      p_workplace: body.workplace || null,
      p_work_phone: body.work_phone || null,
      p_notes: body.notes || null,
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
