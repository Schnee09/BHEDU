/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, PUT } from '@/app/api/admin/students/[id]/guardians/[guardianId]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { canAccessStudent } from '@/lib/auth/classAccess';
import { logger } from '@/lib/logger';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

const guardianQuery: Record<string, jest.Mock> = {};
for (const method of ['select', 'eq', 'neq', 'update', 'delete']) {
  guardianQuery[method] = jest.fn(() => guardianQuery);
}
guardianQuery.maybeSingle = jest.fn();
guardianQuery.single = jest.fn();
const auditInsert = jest.fn().mockResolvedValue({ error: null });
const guardianRpc = jest.fn();

const context = {
  params: Promise.resolve({ id: 'student-1', guardianId: 'guardian-1' }),
};

function request(method: 'PUT' | 'DELETE', body: unknown = { name: 'Người giám hộ A' }) {
  return new NextRequest('http://localhost/api/admin/students/student-1/guardians/guardian-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PUT' ? JSON.stringify(body) : undefined,
  });
}

describe('/api/admin/students/[id]/guardians/[guardianId]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(canAccessStudent).mockResolvedValue(true);
    for (const method of ['select', 'eq', 'neq', 'update', 'delete']) {
      guardianQuery[method]!.mockReturnValue(guardianQuery);
    }
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: {
        from: jest.fn((table: string) =>
          table === 'audit_logs' ? { insert: auditInsert } : guardianQuery
        ),
        rpc: guardianRpc,
      },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);
    guardianRpc.mockResolvedValue({
      data: { id: 'guardian-1', name: 'Người giám hộ A' },
      error: null,
    });
  });

  it('returns 401 when no authenticated profile is available', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PUT(request('PUT'), context);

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

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(403);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('records the authenticated profile when updating a guardian', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery.maybeSingle!.mockResolvedValue({
      data: { id: 'guardian-1', student_id: 'student-1' },
      error: null,
    });
    guardianQuery.single!.mockResolvedValue({
      data: { id: 'guardian-1', name: 'Người giám hộ A' },
      error: null,
    });

    const response = await PUT(request('PUT'), context);

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_id: 'admin-1',
        resource_id: 'guardian-1',
      })
    );
    expect(guardianRpc).toHaveBeenCalledWith('update_guardian_atomic', {
      p_id: 'guardian-1',
      p_student_id: 'student-1',
      p_updates: { name: expect.any(String) },
    });
  });

  it.each([
    ['returns not found when the guardian does not exist', null, null, 404],
    ['reports a failure when the guardian lookup fails', null, { message: 'query failed' }, 500],
  ] as const)('%s', async (_name, guardian, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery.maybeSingle!.mockResolvedValue({ data: guardian, error });

    const response = await PUT(request('PUT'), context);

    expect(response.status).toBe(expectedStatus);
    expect(guardianRpc).not.toHaveBeenCalled();
  });

  it('rejects an update without supported fields', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery.maybeSingle!.mockResolvedValue({
      data: { id: 'guardian-1', student_id: 'student-1' },
      error: null,
    });
    const emptyRequest = new NextRequest(
      'http://localhost/api/admin/students/student-1/guardians/guardian-1',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unsupported: true }),
      }
    );

    const response = await PUT(emptyRequest, context);

    expect(response.status).toBe(400);
    expect(guardianRpc).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty name', { name: '   ' }],
    ['a non-string phone', { phone: 123 }],
    ['an invalid relationship', { relationship: 'friend' }],
    ['a non-boolean primary flag', { is_primary_contact: 'yes' }],
  ])('rejects %s before looking up the guardian', async (_label, body) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PUT(request('PUT', body), context);

    expect(response.status).toBe(400);
    expect(guardianQuery.maybeSingle).not.toHaveBeenCalled();
    expect(guardianRpc).not.toHaveBeenCalled();
  });

  it('keeps a successful update response and reports an audit failure', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery.maybeSingle!.mockResolvedValue({
      data: { id: 'guardian-1', student_id: 'student-1' },
      error: null,
    });
    auditInsert.mockResolvedValueOnce({ error: { message: 'audit failed' } });

    const response = await PUT(request('PUT'), context);

    expect(response.status).toBe(200);
    expect(logger.error).toHaveBeenCalledWith(
      'Guardian updated but audit log creation failed:',
      expect.objectContaining({ message: 'audit failed' })
    );
  });

  it.each([
    ['PUT', PUT],
    ['DELETE', DELETE],
  ] as const)('rejects %s outside the student scope', async (method, handler) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await handler(request(method), context);

    expect(response.status).toBe(403);
    expect(guardianQuery.select).not.toHaveBeenCalled();
  });

  it.each([
    ['deletes a guardian in the student scope', { id: 'guardian-1' }, null, 200],
    ['returns not found when the guardian disappears', null, null, 404],
    ['reports a guardian deletion failure', null, { message: 'delete failed' }, 500],
  ] as const)('%s', async (_name, deletedGuardian, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery
      .maybeSingle!.mockResolvedValueOnce({
        data: { id: 'guardian-1', student_id: 'student-1', name: 'Người giám hộ A' },
        error: null,
      })
      .mockResolvedValueOnce({ data: deletedGuardian, error });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(guardianQuery.delete).toHaveBeenCalledTimes(1);
    expect(guardianQuery.eq).toHaveBeenCalledWith('student_id', 'student-1');
    expect(auditInsert).toHaveBeenCalledTimes(expectedStatus === 200 ? 1 : 0);
  });

  it.each([
    ['returns not found for a missing guardian', null, null, 404],
    ['reports a guardian lookup failure', null, { message: 'query failed' }, 500],
  ] as const)('%s', async (_name, guardian, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery.maybeSingle!.mockResolvedValue({ data: guardian, error });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(guardianQuery.delete).not.toHaveBeenCalled();
  });

  it('keeps a successful response and reports an audit failure', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    guardianQuery
      .maybeSingle!.mockResolvedValueOnce({
        data: { id: 'guardian-1', student_id: 'student-1', name: 'Người giám hộ A' },
        error: null,
      })
      .mockResolvedValueOnce({ data: { id: 'guardian-1' }, error: null });
    auditInsert.mockResolvedValueOnce({ error: { message: 'audit failed' } });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(200);
    expect(logger.error).toHaveBeenCalledWith(
      'Guardian deleted but audit log creation failed:',
      expect.objectContaining({ message: 'audit failed' })
    );
  });
});
