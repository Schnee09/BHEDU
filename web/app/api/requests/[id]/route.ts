/**
 * Student Request Detail API
 * PATCH /api/requests/[id] - Review / update request status
 * DELETE /api/requests/[id] - Delete request
 */

import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';
import { studentRequestService } from '@/lib/services/StudentRequestService';
import { canChangeStudentRequestStatus } from '@/lib/auth/studentRequestAccess';
import { getAuthContext } from '@/lib/auth/guard';
import type { UserRole } from '@/lib/auth/core';
import { reviewStudentRequestSchema } from '@/lib/schemas/requests/studentRequest';
import { sendPushToUsers } from '@/lib/notifications/fcm';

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

    const profile = auth.profile;

    if (!profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = reviewStudentRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu không hợp lệ', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const serviceSupabase = createServiceClient();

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

    // Best-effort FCM push dispatch (in-app row is already created by StudentRequestService)
    if (parsed.data.status === 'approved' || parsed.data.status === 'rejected') {
      try {
        const recipients = [existing.student_id, existing.parent_id].filter((id): id is string =>
          Boolean(id)
        );
        const typeLabel =
          existing.request_type === 'leave_absence'
            ? 'Đơn xin nghỉ phép'
            : existing.request_type === 'makeup_class'
              ? 'Đơn xin học bù'
              : existing.request_type === 'class_transfer'
                ? 'Đơn xin chuyển lớp'
                : 'Đơn bảo lưu';
        const statusText =
          parsed.data.status === 'approved' ? 'đã được PHÊ DUYỆT' : 'đã bị TỪ CHỐI';
        await sendPushToUsers(recipients, {
          title: `Kết quả xét duyệt: ${typeLabel}`,
          body: `${typeLabel}${existing.request_date ? ` ngày ${existing.request_date}` : ''} ${statusText}.${parsed.data.reviewer_note ? ` Phản hồi: "${parsed.data.reviewer_note}"` : ''}`,
          category: 'academic',
          link: '/dashboard/requests',
        });
      } catch (pushErr) {
        console.warn('Request review push dispatch skipped:', pushErr);
      }
    }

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
