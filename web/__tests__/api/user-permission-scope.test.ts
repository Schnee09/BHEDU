/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as GET_USER } from '@/app/api/admin/permissions/users/[userId]/route';
import { GET as GET_USERS } from '@/app/api/admin/permissions/users/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

afterAll(() => {
  consoleError.mockRestore();
});

describe('user permission management scope', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does not list users for a custom role even with permissions.manage', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1' },
      role: 'permission_manager',
      user: { id: 'auth-staff-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET_USERS(
      new NextRequest('http://localhost/api/admin/permissions/users')
    );

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('returns an empty page when an admin filters for a protected role', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
      user: { id: 'auth-admin-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET_USERS(
      new NextRequest('http://localhost/api/admin/permissions/users?role=owner')
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.users).toEqual([]);
    expect(json.pagination.total).toBe(0);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('prevents an admin from reading a protected user permission profile', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
      user: { id: 'auth-admin-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const profileQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.maybeSingle.mockResolvedValue({
      data: { id: 'owner-1', role: 'owner', email: 'owner@example.com' },
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue(profileQuery),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET_USER(
      new NextRequest('http://localhost/api/admin/permissions/users/owner-1'),
      { params: Promise.resolve({ userId: 'owner-1' }) }
    );

    expect(response.status).toBe(403);
    expect(createServiceClient).toHaveBeenCalledTimes(1);
  });

  it('returns 404 when the permission profile does not exist', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
      user: { id: 'auth-admin-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const profileQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue(profileQuery),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET_USER(
      new NextRequest('http://localhost/api/admin/permissions/users/missing'),
      { params: Promise.resolve({ userId: 'missing' }) }
    );

    expect(response.status).toBe(404);
  });

  it('does not report empty permissions when the permission query fails', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
      user: { id: 'auth-admin-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const profileQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.maybeSingle.mockResolvedValue({
      data: { id: 'teacher-1', role: 'teacher', email: 'teacher@example.com' },
      error: null,
    });
    const customPermissionsQuery = {
      select: jest.fn(),
      eq: jest.fn(),
    };
    customPermissionsQuery.select.mockReturnValue(customPermissionsQuery);
    customPermissionsQuery.eq.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'profiles') return profileQuery;
        if (table === 'user_permissions') return customPermissionsQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET_USER(
      new NextRequest('http://localhost/api/admin/permissions/users/teacher-1'),
      { params: Promise.resolve({ userId: 'teacher-1' }) }
    );
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe('Failed to fetch custom permissions');
  });
});
