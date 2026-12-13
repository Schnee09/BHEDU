/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, GET, PATCH } from '@/app/api/attendance/[id]/route';
import { GET as GET_STATS } from '@/app/api/attendance/stats/route';
import { getAuthContext } from '@/lib/auth/guard';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';
import { canAccessClass, canAccessStudent } from '@/lib/auth/classAccess';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/repositories/AttendanceRepository', () => ({
  AttendanceRepository: jest.fn(),
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({
  canAccessClass: jest.fn(),
  canAccessStudent: jest.fn(),
}));
jest.mock('@/lib/auth/rateLimit', () => ({
  checkRateLimit: jest.fn(() => ({ allowed: true })),
  getRateLimitIdentifier: jest.fn(() => 'test'),
  rateLimitConfigs: { api: {} },
}));
jest.mock('@/lib/logger', () => ({ logger: { error: jest.fn() } }));

const context = { params: Promise.resolve({ id: 'attendance-1' }) };

type AttendanceHandler = (request: NextRequest) => Promise<Response>;

const handlers: Array<[string, AttendanceHandler, 'GET' | 'PATCH' | 'DELETE', string]> = [
  ['attendance detail', (request) => GET(request, context), 'GET', 'attendance.view'],
  ['attendance update', (request) => PATCH(request, context), 'PATCH', 'attendance.manage'],
  ['attendance deletion', (request) => DELETE(request, context), 'DELETE', 'attendance.manage'],
  ['attendance statistics', GET_STATS, 'GET', 'attendance.view'],
];

function request(method: 'GET' | 'PATCH' | 'DELETE') {
  return new NextRequest('http://localhost/api/attendance/test?classId=class-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PATCH' ? JSON.stringify({ status: 'present' }) : undefined,
  });
}

describe('attendance authorization', () => {
  const findById = jest.fn();
  const findByIdWithDetails = jest.fn();
  const deleteRecord = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createServiceClient).mockReturnValue({} as ReturnType<typeof createServiceClient>);
    jest.mocked(AttendanceRepository).mockImplementation(
      () =>
        ({
          findById,
          findByIdWithDetails,
          delete: deleteRecord,
        }) as unknown as AttendanceRepository
    );
    findById.mockResolvedValue({ id: 'attendance-1', class_id: 'class-1' });
    findByIdWithDetails.mockResolvedValue({
      id: 'attendance-1',
      class_id: 'class-1',
      student_id: 'student-1',
    });
    deleteRecord.mockResolvedValue(undefined);
    jest.mocked(canAccessClass).mockResolvedValue(true);
    jest.mocked(canAccessStudent).mockResolvedValue(false);
  });

  it.each(handlers)(
    'returns 401 for %s without a profile',
    async (_name, handler, method, permission) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: null,
        role: null,
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await handler(request(method));

      expect(response.status).toBe(401);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), permission);
    }
  );

  it.each(handlers)(
    'returns 403 for %s without its attendance permission',
    async (_name, handler, method, permission) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: { id: 'student-1' },
        role: 'student',
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await handler(request(method));

      expect(response.status).toBe(403);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), permission);
    }
  );

  it('rejects deleting an attendance record outside the assigned class scope', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessClass).mockResolvedValue(false);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(403);
    expect(canAccessClass).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'teacher-1', role: 'teacher' },
      'class-1'
    );
    expect(deleteRecord).not.toHaveBeenCalled();
  });

  it('allows a student to view their own attendance record', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'student-1' },
      role: 'student',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessClass).mockResolvedValue(false);
    jest.mocked(canAccessStudent).mockResolvedValue(true);

    const response = await GET(request('GET'), context);

    expect(response.status).toBe(200);
    expect(canAccessStudent).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'student-1', role: 'student' },
      'student-1'
    );
  });

  it('rejects viewing an attendance record unrelated to the current user', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1' },
      role: 'parent',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessClass).mockResolvedValue(false);
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await GET(request('GET'), context);

    expect(response.status).toBe(403);
  });

  it('returns 404 instead of deleting a missing attendance record', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    findById.mockResolvedValue(null);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(404);
    expect(canAccessClass).not.toHaveBeenCalled();
    expect(deleteRecord).not.toHaveBeenCalled();
  });

  it('deletes an attendance record inside the assigned class scope', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(200);
    expect(deleteRecord).toHaveBeenCalledWith('attendance-1');
  });
});
