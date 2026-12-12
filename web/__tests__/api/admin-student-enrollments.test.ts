/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/students/[id]/enrollments/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { canAccessStudent } from '@/lib/auth/classAccess';
import { logger } from '@/lib/logger';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));

const context = { params: Promise.resolve({ id: 'student-1' }) };
const request = new NextRequest('http://localhost/api/admin/students/student-1/enrollments');

describe('GET /api/admin/students/[id]/enrollments authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when no authenticated profile is available', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request, context);

    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(request, 'students.view');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('returns 403 when the profile lacks students.view', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-2' },
      role: 'student',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request, context);

    expect(response.status).toBe(403);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('rejects an authorized viewer outside the student scope', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(getDataClient).mockResolvedValue({ supabase: {} } as any);
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await GET(request, context);

    expect(response.status).toBe(403);
    expect(canAccessStudent).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'teacher-1', role: 'teacher' },
      'student-1'
    );
  });

  it('returns 500 instead of 404 when student verification fails', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(true);

    const profileQuery: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq']) {
      profileQuery[method] = jest.fn(() => profileQuery);
    }
    profileQuery.maybeSingle = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { from: jest.fn(() => profileQuery) },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await GET(request, context);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Failed to verify student' });
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to verify student before fetching enrollments',
      expect.objectContaining({ studentId: 'student-1' })
    );
  });
});
