import { apiPaginated, apiSuccess, createApiHandler, createGetHandler } from '@/lib/api/apiHandler';
import { linkService } from '@/lib/services/linkService';
import { parentStudentLinkSchema } from '@/lib/schemas';

export const GET = createGetHandler(
  { allowedRoles: ['parent'], permission: 'parent.view_students' },
  async ({ user }) => {
    const { links, total } = await linkService.getLinks({ parentId: user.id });
    return apiPaginated(links, { page: 1, pageSize: total, total });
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
