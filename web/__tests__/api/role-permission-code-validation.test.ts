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

const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

afterAll(() => {
  consoleError.mockRestore();
});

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

  it('reports an atomic override update failure', async () => {
    jest.mocked(resolveServerPermission).mockResolvedValue(true);
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    jest.mocked(createServiceClient).mockReturnValue({
      rpc,
    } as unknown as ReturnType<typeof createServiceClient>);
    const request = new NextRequest('http://localhost/api/admin/permissions/roles/teacher', {
      method: 'POST',
      body: JSON.stringify({ permission_code: 'students.view' }),
    });

    const response = await POST(request, validContext);

    expect(response.status).toBe(500);
    expect(rpc).toHaveBeenCalledWith('set_role_permission_override_atomic', {
      p_role: 'teacher',
      p_permission_code: 'students.view',
      p_is_denied: false,
      p_granted_by: 'owner-1',
      p_notes: null,
    });
  });

  it('updates a role override and writes its audit atomically', async () => {
    jest.mocked(resolveServerPermission).mockResolvedValue(true);
    const rpc = jest.fn().mockResolvedValue({
      data: { role: 'teacher', permission_code: 'students.view' },
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      rpc,
    } as unknown as ReturnType<typeof createServiceClient>);
    const request = new NextRequest('http://localhost/api/admin/permissions/roles/teacher', {
      method: 'POST',
      body: JSON.stringify({ permission_code: 'students.view', notes: 'Cần cho công việc' }),
    });

    const response = await POST(request, validContext);

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('set_role_permission_override_atomic', {
      p_role: 'teacher',
      p_permission_code: 'students.view',
      p_is_denied: false,
      p_granted_by: 'owner-1',
      p_notes: 'Cần cho công việc',
    });
  });

  it('removes a role override and writes its audit atomically', async () => {
    const overrideQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    overrideQuery.select.mockReturnValue(overrideQuery);
    overrideQuery.eq.mockReturnValue(overrideQuery);
    overrideQuery.maybeSingle.mockResolvedValue({
      data: { is_denied: false },
      error: null,
    });
    const rpc = jest.fn().mockResolvedValue({ data: true, error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue(overrideQuery),
      rpc,
    } as unknown as ReturnType<typeof createServiceClient>);
    const request = new NextRequest(
      'http://localhost/api/admin/permissions/roles/teacher?permission_code=students.view',
      { method: 'DELETE' }
    );

    const response = await DELETE(request, validContext);

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('remove_role_permission_override_atomic', {
      p_role: 'teacher',
      p_permission_code: 'students.view',
      p_performed_by: 'owner-1',
    });
  });

  it('does not fall back when base permissions cannot be read', async () => {
    const overridesQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      order: jest.fn(),
    };
    overridesQuery.select.mockReturnValue(overridesQuery);
    overridesQuery.eq.mockReturnValue(overridesQuery);
    overridesQuery.order.mockResolvedValue({ data: [], error: null });
    const basePermissionsQuery = {
      select: jest.fn(),
      eq: jest.fn(),
    };
    basePermissionsQuery.select.mockReturnValue(basePermissionsQuery);
    basePermissionsQuery.eq.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'role_permission_overrides') return overridesQuery;
        if (table === 'role_permissions') return basePermissionsQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET(
      new NextRequest('http://localhost/api/admin/permissions/roles/teacher'),
      validContext
    );
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe('Failed to fetch base permissions');
  });
});
