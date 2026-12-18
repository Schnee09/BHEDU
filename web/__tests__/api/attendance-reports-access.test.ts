/**
 * @jest-environment node
 */
import { GET } from '@/app/api/attendance/reports/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { canAccessClass, canAccessStudent } from '@/lib/auth/classAccess';

const CLASS_ID = '123e4567-e89b-42d3-a456-426614174000';
const STUDENT_ID = '223e4567-e89b-42d3-a456-426614174000';
const OTHER_STUDENT_ID = '323e4567-e89b-42d3-a456-426614174000';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({
  canAccessClass: jest.fn(),
  canAccessStudent: jest.fn(),
}));
jest.mock('@/lib/repositories/AttendanceRepository', () => ({
  AttendanceRepository: jest.fn(),
}));

function request(search = '') {
  const value: any = new Request(`http://localhost/api/attendance/reports${search}`);
  value.nextUrl = new URL(value.url);
  return value;
}

function authenticate(role: string, id = `${role}-1`) {
  (getAuthContext as jest.Mock).mockResolvedValue({
    authorized: true,
    profile: { id, email: `${id}@example.com` },
    role,
  });
}

describe('GET /api/attendance/reports access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (createServiceClient as jest.Mock).mockReturnValue({});
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      findAll: jest.fn().mockResolvedValue([]),
    }));
  });

  it('requires attendance.view before querying attendance records', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-1', email: 'student@example.com' },
      role: 'student',
    });

    const response = await GET(request(), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.anything(), 'attendance.view');
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('allows a custom role to view an assigned class only', async () => {
    authenticate('attendance_coordinator', 'coordinator-1');
    (canAccessClass as jest.Mock).mockResolvedValue(true);

    const response = await GET(request(`?classId=${CLASS_ID}`), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(canAccessClass).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'coordinator-1', role: 'attendance_coordinator' },
      CLASS_ID
    );
  });

  it('requires a class scope for a custom operational role', async () => {
    authenticate('attendance_coordinator', 'coordinator-1');

    const response = await GET(request(), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(400);
    expect(canAccessClass).not.toHaveBeenCalled();
  });

  it('forces students to their own attendance records', async () => {
    authenticate('student', STUDENT_ID);
    const findAll = jest.fn().mockResolvedValue([]);
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({ findAll }));

    const response = await GET(request(`?studentId=${OTHER_STUDENT_ID}`), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(expect.objectContaining({ student_id: STUDENT_ID }));
    expect(canAccessClass).not.toHaveBeenCalled();
  });

  it('allows a parent to report attendance for a linked student', async () => {
    authenticate('parent', 'parent-1');
    jest.mocked(canAccessStudent).mockResolvedValue(true);
    const findAll = jest.fn().mockResolvedValue([]);
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({ findAll }));

    const response = await GET(request(`?studentId=${STUDENT_ID}`), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(canAccessStudent).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'parent-1', role: 'parent' },
      STUDENT_ID
    );
    expect(findAll).toHaveBeenCalledWith(expect.objectContaining({ student_id: STUDENT_ID }));
    expect(canAccessClass).not.toHaveBeenCalled();
  });

  it('rejects a parent attendance report without a student scope', async () => {
    authenticate('parent', 'parent-1');

    const response = await GET(request(), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(400);
    expect(canAccessStudent).not.toHaveBeenCalled();
  });

  it('rejects a parent attendance report for an unrelated student', async () => {
    authenticate('parent', 'parent-1');
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await GET(request(`?studentId=${OTHER_STUDENT_ID}`), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(403);
  });

  it('rejects invalid report filters before creating a service-role client', async () => {
    authenticate('admin', 'admin-1');

    const response = await GET(request('?startDate=2026-12-31&endDate=2026-12-01'), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('forwards bounded page and limit parameters to AttendanceRepository', async () => {
    authenticate('admin', 'admin-1');
    const findAll = jest
      .fn()
      .mockResolvedValue({ data: [], total: 0, page: 2, pageSize: 25, totalPages: 0 });
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({ findAll }));

    const response = await GET(request('?page=2&limit=25'), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 2,
        limit: 25,
      })
    );
  });
});
