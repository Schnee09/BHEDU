import { apiPaginated, apiSuccess, createApiHandler, createGetHandler } from '@/lib/api/apiHandler';
import { linkService } from '@/lib/services/linkService';
import { parentStudentLinkSchema } from '@/lib/schemas';
import { parseBoundedInteger } from '@/lib/api/queryParams';

export const GET = createGetHandler(
  { allowedRoles: ['parent'], permission: 'parent.view_students' },
  async ({ user, searchParams }) => {
    const page = parseBoundedInteger(searchParams.get('page'), {
      defaultValue: 1,
      max: 10_000,
    });
    const pageSize = parseBoundedInteger(
      searchParams.get('pageSize') ?? searchParams.get('limit'),
      { defaultValue: 20, max: 100 }
    );
    const result = await linkService.getLinks({ parentId: user.id, page, pageSize });
    return apiPaginated(result.links, {
      page: result.page,
      pageSize: result.pageSize,
      total: result.total,
    });
  }
);

export const POST = createApiHandler(
  {
    allowedRoles: ['parent'],
    permission: 'parent.link_student',
    bodySchema: parentStudentLinkSchema.omit({ parent_id: true, status: true }),
  },
  async ({ body, user }) => {
    const link = await linkService.requestLink({
      ...body,
      parent_id: user.id,
      status: 'pending',
    });

    return apiSuccess(link, {
      message: 'Đã gửi yêu cầu kết nối thành công',
    });
  }
);
