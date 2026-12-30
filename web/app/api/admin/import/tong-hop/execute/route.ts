import { apiSuccess, createApiHandler } from '@/lib/api/apiHandler';
import { ValidationError } from '@/lib/api/errors';
import { createServiceClient } from '@/lib/supabase/server';
import { executeTongHopPilotImport } from '@/lib/imports/tongHopImporter';
import {
  assertTongHopImportPermissions,
  loadParsedTongHopFromRequest,
} from '@/lib/imports/tongHopRouteHelper';

export const runtime = 'nodejs';

export const POST = createApiHandler(
  { permission: 'students.import' },
  async ({ request, user }) => {
    await assertTongHopImportPermissions(user);
    const { parsed, fileName, fileSize, importInvoices } =
      await loadParsedTongHopFromRequest(request);
    if (importInvoices) {
      await assertTongHopImportPermissions(user, { requireFinanceManage: true });
    }
    if (parsed.classes.length === 0) {
      throw new ValidationError('Không có lớp học nào khớp bộ lọc để thực hiện import thử.');
    }

    const supabase = createServiceClient();
    const result = await executeTongHopPilotImport(supabase, parsed, {
      actorId: user.id,
      fileName,
      fileSize,
      importInvoices,
    });

    return apiSuccess(result);
  }
);
