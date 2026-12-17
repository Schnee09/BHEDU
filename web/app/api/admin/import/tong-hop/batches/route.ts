import { apiSuccess, createGetHandler } from '@/lib/api/apiHandler';
import { createServiceClient } from '@/lib/supabase/server';
import { listTongHopBatches } from '@/lib/imports/tongHopImporter';
import { assertTongHopImportPermissions } from '@/lib/imports/tongHopRouteHelper';

export const GET = createGetHandler({ permission: 'students.import' }, async ({ user }) => {
  await assertTongHopImportPermissions(user);
  const supabase = createServiceClient();
  const batches = await listTongHopBatches(supabase, 20);
  return apiSuccess({ batches });
});
