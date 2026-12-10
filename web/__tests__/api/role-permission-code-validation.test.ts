/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, GET, POST } from '@/app/api/admin/permissions/roles/[role]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({ resolveServerPermission: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const context = { params: Promise.resolve({ role: '_invalid role' }) };

describe('role permission override code validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'owner-1' },
      role: 'owner',
      user: { id: 'auth-owner-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it.each([
    ['GET', GET, new NextRequest('http://localhost/api/admin/permissions/roles/bad')],
    [
      'POST',
      POST,
      new NextRequest('http://localhost/api/admin/permissions/roles/bad', {
        method: 'POST',
        body: JSON.stringify({ permission_code: 'students.view' }),
      }),
    ],
    [
      'DELETE',
      DELETE,
      new NextRequest(
        'http://localhost/api/admin/permissions/roles/bad?permission_code=students.view',
        { method: 'DELETE' }
      ),
    ],
  ] as const)('rejects malformed role codes for %s', async (_method, handler, request) => {
    const response = await handler(request, context);

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});

describe('role permission override payload validation', () => {
  const validContext = { params: Promise.resolve({ role: 'teacher' }) };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'owner-1' },
      role: 'owner',
      user: { id: 'auth-owner-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it.each([
    null,
    [],
    { permission_code: 'students.view', is_denied: 'false' },
    { permission_code: 'students.view', is_denied: null },
    { permission_code: 'students.view', notes: 42 },
    { permission_code: 'students.view', notes: 'x'.repeat(501) },
  ])('rejects invalid override payload %p before accessing the database', async (body) => {
    const request = new NextRequest('http://localhost/api/admin/permissions/roles/teacher', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const response = await POST(request, validContext);

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('prevents an owner from granting a permission they do not have', async () => {
    jest.mocked(resolveServerPermission).mockResolvedValue(false);
    const request = new NextRequest('http://localhost/api/admin/permissions/roles/teacher', {
      method: 'POST',
      body: JSON.stringify({ permission_code: 'system.settings', is_denied: false }),
    });

    const response = await POST(request, validContext);

    expect(response.status).toBe(403);
    expect(resolveServerPermission).toHaveBeenCalledWith('owner-1', 'owner', 'system.settings');
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('prevents an owner from restoring a permission they do not have', async () => {
    jest.mocked(resolveServerPermission).mockResolvedValue(false);
    const overrideQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    overrideQuery.select.mockReturnValue(overrideQuery);
    overrideQuery.eq.mockReturnValue(overrideQuery);
    overrideQuery.maybeSingle.mockResolvedValue({
      data: { is_denied: true },
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue(overrideQuery),
    } as unknown as ReturnType<typeof createServiceClient>);
    const request = new NextRequest(
      'http://localhost/api/admin/permissions/roles/teacher?permission_code=system.settings',
      { method: 'DELETE' }
    );

    const response = await DELETE(request, validContext);

    expect(response.status).toBe(403);
    expect(resolveServerPermission).toHaveBeenCalledWith('owner-1', 'owner', 'system.settings');
    expect(overrideQuery.maybeSingle).toHaveBeenCalledTimes(1);
  });
});
