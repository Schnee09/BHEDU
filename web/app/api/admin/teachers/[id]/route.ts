import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api';
import { userService } from '@/lib/services/userService';
import { updateProfileSchema } from '@/lib/schemas';
import { ConflictError, NotFoundError } from '@/lib/api/errors';
import { createServiceClient } from '@/lib/supabase/server';
import { TeacherRepository } from '@/lib/repositories/TeacherRepository';

/**
 * GET /api/admin/teachers/[id]
 * Standardized teacher details with history
 */
export const GET = createGetHandler({ permission: 'users.view' }, async ({ params }) => {
  const id = params.id as string;
  const supabase = createServiceClient();
  const repository = new TeacherRepository(supabase);

  const detail = await repository.findDetailById(id);

  if (!detail) {
    throw new NotFoundError('Teacher not found');
  }

  return apiSuccess(detail, {
    // Compatibility wrapper
    teacher: detail,
  });
});

/**
 * PATCH /api/admin/teachers/[id]
 * Standardized update
 */
export const PATCH = createApiHandler(
  {
    permission: 'users.edit',
    bodySchema: updateProfileSchema.partial(),
  },
  async ({ params, body }) => {
    const id = params.id as string;

    // Use centralized UserService for profile updates
    const updated = await userService.updateProfile(id, body);

    return apiSuccess(updated, {
      message: 'Thông tin giáo viên đã được cập nhật thành công.',
    });
  }
);

/**
 * DELETE /api/admin/teachers/[id]
 * Standardized deactivation
 */
export const DELETE = createApiHandler({ permission: 'users.delete' }, async ({ params }) => {
  const id = params.id as string;
  const supabase = createServiceClient();

  // Check for active assignments before deactivating
  const { count: activeClasses, error: classCheckError } = await supabase
    .from('classes')
    .select('id', { count: 'exact', head: true })
    .eq('teacher_id', id)
    .eq('status', 'active');

  if (classCheckError) {
    throw new Error(`Failed to check active teacher classes: ${classCheckError.message}`);
  }

  if (activeClasses && activeClasses > 0) {
    throw new ConflictError(
      `Không thể vô hiệu hóa giáo viên đang có ${activeClasses} lớp học đang hoạt động.`
    );
  }

  // Standardized inactivation status
  const { data: deactivated, error: updateError } = await supabase
    .from('profiles')
    .update({ is_active: false, status: 'inactive' })
    .eq('id', id)
    .select('id')
    .maybeSingle();

  if (updateError) {
    throw new Error(`Failed to deactivate teacher: ${updateError.message}`);
  }
  if (!deactivated) {
    throw new NotFoundError('Teacher not found');
  }

  return apiSuccess(null, {
    message: 'Giáo viên đã được vô hiệu hóa thành công.',
  });
});
