import { apiSuccess, createApiHandler } from '@/lib/api/apiHandler';
import { createServiceClient } from '@/lib/supabase/server';
import { buildTongHopDryRunPreview } from '@/lib/imports/tongHopImporter';
import {
  assertTongHopImportPermissions,
  loadParsedTongHopFromRequest,
} from '@/lib/imports/tongHopRouteHelper';

export const runtime = 'nodejs';

export const POST = createApiHandler(
  { permission: 'students.import' },
  async ({ request, user }) => {
    await assertTongHopImportPermissions(user);
    const { parsed, fileName, fileSize } = await loadParsedTongHopFromRequest(request);
    const supabase = createServiceClient();
    const preview = await buildTongHopDryRunPreview(supabase, parsed);

    return apiSuccess({
      fileName,
      fileSize,
      preview,
    });
  }
);
