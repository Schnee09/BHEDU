/**
 * Student Request Detail API
 * PATCH /api/requests/[id] - Review / update request status
 * DELETE /api/requests/[id] - Delete request
 */

import { NextResponse } from 'next/server';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';
import { studentRequestService } from '@/lib/services/StudentRequestService';
import { canChangeStudentRequestStatus } from '@/lib/auth/studentRequestAccess';
import { getAuthContext } from '@/lib/auth/guard';
import type { UserRole } from '@/lib/auth/core';
import { z } from 'zod';

const reviewRequestSchema = z.object({
  status: z.enum(['approved', 'rejected', 'cancelled']),
  reviewer_note: z.string().optional().nullable(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const resolvedParams = await params;
    const requestId = resolvedParams.id;

    const supabase = createClientFromRequest(request as any);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const serviceSupabase = createServiceClient();
    let { data: profile } = await serviceSupabase
      .from('profiles')
      .select('id, user_id, role, full_name')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!profile) {
      const result = await serviceSupabase
        .from('profiles')
        .select('id, user_id, role, full_name')
        .eq('id', user.id)
        .maybeSingle();
      profile = result.data;
    }

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = reviewRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu không hợp lệ', details: parsed.error.format() },
        { status: 400 }
      );
    }

    // Permission check
    const existing = await studentRequestRepository.findById(requestId);
    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy đơn' }, { status: 404 });
    }

    let isAssignedTeacher = false;
    if (
      !['student', 'parent', 'admin', 'owner', 'super_admin', 'staff'].includes(profile.role) &&
      existing.class_id
    ) {
      const { data: assignedClass } = await serviceSupabase
        .from('classes')
        .select('id')
        .eq('id', existing.class_id)
        .eq('teacher_id', profile.id)
        .maybeSingle();

      isAssignedTeacher = !!assignedClass;
    }

    const isOwner = existing.student_id === profile.id || existing.parent_id === profile.id;
    if (
      !canChangeStudentRequestStatus({
        role: profile.role as UserRole,
        currentStatus: existing.status,
        nextStatus: parsed.data.status,
        isOwner,
        isAssignedTeacher,
      })
    ) {
      return NextResponse.json(
        { error: 'Bạn không có quyền cập nhật trạng thái đơn này' },
        { status: existing.status === 'pending' ? 403 : 409 }
      );
    }

    const updated = await studentRequestService.reviewRequest(requestId, {
      status: parsed.data.status,
      reviewer_id: profile.id,
      reviewer_note: parsed.data.reviewer_note,
    });

    return NextResponse.json({
      success: true,
      data: updated,
      message: `Đã ${
        parsed.data.status === 'approved'
          ? 'phê duyệt'
          : parsed.data.status === 'rejected'
            ? 'từ chối'
            : 'hủy'
      } đơn thành công`,
    });
  } catch (error: any) {
    console.error('Error in PATCH /api/requests/[id]:', error);
    return NextResponse.json({ error: error.message || 'Không thể cập nhật đơn' }, { status: 500 });
  }
}
