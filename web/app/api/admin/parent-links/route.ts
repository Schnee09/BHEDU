import { NextResponse } from 'next/server';
import { apiPaginated, apiSuccess, createApiHandler, createGetHandler } from '@/lib/api/apiHandler';
import { linkService } from '@/lib/services/linkService';
import { adminCreateParentLinkSchema, updateLinkStatusSchema, uuidSchema } from '@/lib/schemas';
import { notifyParentLinkDecision } from '@/lib/notifications/academicAlerts';

export const GET = createGetHandler(
  { permission: 'parent_links.view' },
  async ({ searchParams }) => {
    const parsedPage = Number(searchParams.get('page'));
    const parsedLimit = Number(searchParams.get('limit'));
    const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const limit =
      Number.isInteger(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 20;
    const requestedStatus = searchParams.get('status');
    const status = ['pending', 'approved', 'rejected', 'revoked'].includes(requestedStatus ?? '')
      ? requestedStatus!
      : 'all';

    const { links, total } = await linkService.getLinks({
      page,
      pageSize: limit,
      status,
    });

    return apiPaginated(links, { page, pageSize: limit, total });
  }
);

export const POST = createApiHandler(
  {
    permission: 'parent_links.approve',
    bodySchema: adminCreateParentLinkSchema,
  },
  async ({ body, user }) => {
    const link = await linkService.createDirectLink(body, user.id);
    const studentObj = Array.isArray(link?.student) ? link.student[0] : link?.student;
    try {
      await notifyParentLinkDecision({
        parentId: link?.parent_id,
        studentName: studentObj?.full_name ?? null,
        status: 'approved',
        notes: body.notes ?? null,
      });
    } catch {
      // Best-effort notification
    }
    return NextResponse.json(
      {
        success: true,
        data: link,
        message: 'Đã liên kết phụ huynh với học sinh thành công',
      },
      { status: 201 }
    );
  }
);

export const PATCH = createApiHandler(
  {
    permission: 'parent_links.approve',
    bodySchema: updateLinkStatusSchema,
  },
  async ({ body, user }) => {
    const link = await linkService.updateLinkStatus(body, user.id);
    const studentObj = Array.isArray(link?.student) ? link.student[0] : link?.student;
    await notifyParentLinkDecision({
      parentId: link?.parent_id,
      studentName: studentObj?.full_name ?? null,
      status: body.status,
      notes: body.notes ?? null,
    });
    return apiSuccess(link, {
      message: 'Đã cập nhật trạng thái liên kết',
    });
  }
);

export const DELETE = createApiHandler(
  { permission: 'parent_links.approve' },
  async ({ request, user }) => {
    let rawId = new URL(request.url).searchParams.get('id');
    if (!rawId) {
      try {
        const body = (await request.json()) as { id?: unknown };
        if (typeof body?.id === 'string') rawId = body.id;
      } catch {
        rawId = null;
      }
    }

    const parsedId = uuidSchema.safeParse(rawId);
    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: 'ID liên kết không hợp lệ' },
        { status: 400 }
      );
    }

    const link = await linkService.revokeLink(parsedId.data, user.id);
    return apiSuccess(link, {
      message: 'Đã gỡ liên kết phụ huynh',
    });
  }
);
