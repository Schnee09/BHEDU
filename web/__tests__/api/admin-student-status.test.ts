/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/admin/students/[id]/status/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { canAccessStudent } from '@/lib/auth/classAccess';
import { logger } from '@/lib/logger';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));

const profileQuery: Record<string, jest.Mock> = {};
for (const method of ['select', 'eq', 'update']) profileQuery[method] = jest.fn(() => profileQuery);
profileQuery.maybeSingle = jest.fn();
profileQuery.single = jest.fn();
const auditInsert = jest.fn().mockResolvedValue({ error: null });
const context = { params: Promise.resolve({ id: 'student-1' }) };

function request(body: unknown = { status: 'inactive', reason: 'Tạm nghỉ' }) {
  return new NextRequest('http://localhost/api/admin/students/student-1/status', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function mockAuthorized(role = 'admin') {
  jest.mocked(getAuthContext).mockResolvedValue({
    authorized: true,
    profile: { id: `${role}-1` },
    role,
  } as Awaited<ReturnType<typeof getAuthContext>>);
}

describe('PATCH /api/admin/students/[id]/status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    auditInsert.mockResolvedValue({ error: null });
    jest.mocked(canAccessStudent).mockResolvedValue(true);
    for (const method of ['select', 'eq', 'update'])
      profileQuery[method]!.mockReturnValue(profileQuery);
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: {
        from: jest.fn((table: string) =>
          table === 'audit_logs' ? { insert: auditInsert } : profileQuery
        ),
      },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);
  });

  it('returns 401 when no authenticated profile is available', async () => {
    jest
      .mocked(getAuthContext)
      .mockResolvedValue({ authorized: false, profile: null, role: null } as Awaited<
        ReturnType<typeof getAuthContext>
      >);
    const response = await PATCH(request(), context);
    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'students.edit');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('returns 403 when the profile lacks students.edit', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-2' },
      role: 'student',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await PATCH(request(), context);
    expect(response.status).toBe(403);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('records the authenticated profile in the audit log', async () => {
    mockAuthorized();
    profileQuery.maybeSingle!.mockResolvedValue({
      data: { id: 'student-1', role: 'student', status: 'active', full_name: 'Học sinh A' },
      error: null,
    });
    profileQuery.single!.mockResolvedValue({
      data: { id: 'student-1', status: 'inactive' },
      error: null,
    });
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_id: 'admin-1',
        resource_id: 'student-1',
        details: expect.objectContaining({ previous_status: 'active', new_status: 'inactive' }),
      })
    );
    await expect(response.json()).resolves.toMatchObject({ success: true, audit_logged: true });
  });

  it('returns 500 when the student lookup fails', async () => {
    mockAuthorized();
    profileQuery.maybeSingle!.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    const response = await PATCH(request(), context);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Failed to load student' });
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to load student before status update',
      expect.objectContaining({ studentId: 'student-1' })
    );
  });

  it('rejects an invalid or overly long reason', async () => {
    mockAuthorized();
    const invalidType = await PATCH(request({ status: 'inactive', reason: 123 }), context);
    const tooLong = await PATCH(request({ status: 'inactive', reason: 'a'.repeat(501) }), context);
    expect(invalidType.status).toBe(400);
    expect(tooLong.status).toBe(400);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('reports an audit failure without misreporting the completed update', async () => {
    mockAuthorized();
    profileQuery.maybeSingle!.mockResolvedValue({
      data: { id: 'student-1', role: 'student', status: 'active', full_name: 'Học sinh A' },
      error: null,
    });
    profileQuery.single!.mockResolvedValue({
      data: { id: 'student-1', status: 'inactive' },
      error: null,
    });
    auditInsert.mockResolvedValueOnce({ error: { message: 'audit unavailable' } });
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ success: true, audit_logged: false });
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to record student status audit log',
      expect.objectContaining({ studentId: 'student-1' })
    );
  });

  it('rejects a status change outside the student scope', async () => {
    mockAuthorized('teacher');
    jest.mocked(canAccessStudent).mockResolvedValue(false);
    const response = await PATCH(request(), context);
    expect(response.status).toBe(403);
    expect(profileQuery.select).not.toHaveBeenCalled();
  });
});
