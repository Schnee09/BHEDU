/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/route';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({ resolveServerPermission: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

function request() {
  return new NextRequest('http://localhost/api/search?q=nguyen');
}

describe('global search authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires students.view before creating a database client', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1' },
      role: 'staff',
      reason: "Forbidden: missing permission 'students.view'",
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'students.view');
    expect(resolveServerPermission).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('blocks student, parent, and tutor roles from global search', async () => {
    for (const role of ['student', 'parent', 'tutor']) {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: true,
        profile: { id: `${role}-1` },
        role,
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await GET(request());
      expect(response.status).toBe(403);
      expect(createServiceClient).not.toHaveBeenCalled();
    }
  });

  it('requires classes.view before creating a database client', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(resolveServerPermission).mockResolvedValue(false);

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(resolveServerPermission).toHaveBeenCalledWith('staff-1', 'staff', 'classes.view');
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('returns search results from profiles and classes via service client', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(resolveServerPermission).mockResolvedValue(true);

    const from = jest.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              is: jest.fn(() => ({
                or: jest.fn(() => ({
                  limit: jest.fn().mockResolvedValue({
                    data: [{ id: 'student-1', full_name: 'Nguyen Van A', student_code: 'HS01' }],
                  }),
                })),
              })),
            })),
          })),
        };
      }
      return {
        select: jest.fn(() => ({
          is: jest.fn(() => ({
            ilike: jest.fn(() => ({
              limit: jest.fn().mockResolvedValue({
                data: [{ id: 'class-1', name: 'Toan 9' }],
              }),
            })),
          })),
        })),
      };
    });
    jest.mocked(createServiceClient).mockReturnValue({ from } as never);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(from).toHaveBeenCalledWith('profiles');
    expect(from).toHaveBeenCalledWith('classes');
    expect(body.students).toEqual([
      { id: 'student-1', full_name: 'Nguyen Van A', student_code: 'HS01' },
    ]);
    expect(body.classes).toEqual([{ id: 'class-1', name: 'Toan 9' }]);
  });
});
