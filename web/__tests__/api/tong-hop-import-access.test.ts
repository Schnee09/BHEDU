/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST as PREVIEW } from '@/app/api/admin/import/tong-hop/preview/route';
import { POST as EXECUTE } from '@/app/api/admin/import/tong-hop/execute/route';
import { GET as LIST_BATCHES } from '@/app/api/admin/import/tong-hop/batches/route';
import { POST as ROLLBACK } from '@/app/api/admin/import/tong-hop/batches/[id]/rollback/route';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { createServiceClient } from '@/lib/supabase/server';
import { rollbackTongHopBatch } from '@/lib/imports/tongHopImporter';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({ resolveServerPermission: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn(() => ({})) }));
jest.mock('@/lib/imports/tongHopImporter', () => ({
  buildTongHopDryRunPreview: jest.fn(),
  executeTongHopPilotImport: jest.fn(),
  listTongHopBatches: jest.fn(),
  rollbackTongHopBatch: jest.fn(),
}));

describe('Tong_Hop import routes authorization and validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createServiceClient).mockReturnValue({} as never);
  });

  it('rejects callers missing students.import on preview and execute', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1', email: 'staff@example.com' },
      role: 'staff',
      reason: 'Missing students.import',
    } as never);

    const previewRes = await PREVIEW(
      new NextRequest('http://localhost/api/admin/import/tong-hop/preview', { method: 'POST' }),
      { params: Promise.resolve({}) }
    );
    const executeRes = await EXECUTE(
      new NextRequest('http://localhost/api/admin/import/tong-hop/execute', { method: 'POST' }),
      { params: Promise.resolve({}) }
    );

    expect(previewRes.status).toBe(403);
    expect(executeRes.status).toBe(403);
  });

  it('rejects callers who have students.import but lack classes.manage or enrollments.manage', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1', email: 'teacher@example.com' },
      role: 'teacher',
    } as never);
    jest.mocked(resolveServerPermission).mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const res = await LIST_BATCHES(
      new NextRequest('http://localhost/api/admin/import/tong-hop/batches'),
      { params: Promise.resolve({}) }
    );

    expect(res.status).toBe(403);
  });

  it('validates batch UUID and maps already-rolled-back errors to 409', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1', email: 'admin@example.com' },
      role: 'admin',
    } as never);
    jest.mocked(resolveServerPermission).mockResolvedValue(true);

    const badUuidRes = await ROLLBACK(
      new NextRequest('http://localhost/api/admin/import/tong-hop/batches/not-a-uuid/rollback', {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: 'not-a-uuid' }) }
    );
    expect(badUuidRes.status).toBe(400);

    jest
      .mocked(rollbackTongHopBatch)
      .mockRejectedValue(new Error('Batch này đã được rollback trước đó'));
    const conflictRes = await ROLLBACK(
      new NextRequest(
        'http://localhost/api/admin/import/tong-hop/batches/11111111-1111-4111-8111-111111111111/rollback',
        { method: 'POST' }
      ),
      { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) }
    );
    expect(conflictRes.status).toBe(409);
  });
});
