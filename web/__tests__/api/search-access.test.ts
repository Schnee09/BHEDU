/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/search/route';
import { getAuthContext } from '@/lib/auth/guard';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { createClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({ resolveServerPermission: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createClient: jest.fn() }));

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
    expect(createClient).not.toHaveBeenCalled();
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
    expect(createClient).not.toHaveBeenCalled();
  });

  it('returns search results after both permissions are granted', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(resolveServerPermission).mockResolvedValue(true);

    const from = jest.fn((table: string) => ({
      select: jest.fn(() => ({
        or: jest.fn(() => ({
          limit: jest
            .fn()
            .mockResolvedValue(
              table === 'students'
                ? { data: [{ id: 'student-1', full_name: 'Nguyen Van A' }] }
                : { data: [{ id: 'class-1', name: 'Toan 9' }] }
            ),
        })),
      })),
    }));
    jest.mocked(createClient).mockResolvedValue({ from } as never);

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(from).toHaveBeenCalledWith('students');
    expect(from).toHaveBeenCalledWith('classes');
    expect(body.students).toEqual([{ id: 'student-1', full_name: 'Nguyen Van A' }]);
    expect(body.classes).toEqual([{ id: 'class-1', name: 'Toan 9' }]);
  });
});
