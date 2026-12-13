/**
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/attendance/route';
import { canAccessClass } from '@/lib/auth/classAccess';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/repositories/AttendanceRepository');
jest.mock('@/lib/auth/classAccess', () => ({ canAccessClass: jest.fn() }));

const classQuery = {
  select: jest.fn(),
  eq: jest.fn(),
};
classQuery.select.mockReturnValue(classQuery);

const enrollmentQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  lte: jest.fn(),
  or: jest.fn(),
  is: jest.fn(),
  maybeSingle: jest.fn(),
};
enrollmentQuery.select.mockReturnValue(enrollmentQuery);
enrollmentQuery.eq.mockReturnValue(enrollmentQuery);
enrollmentQuery.lte.mockReturnValue(enrollmentQuery);
enrollmentQuery.or.mockReturnValue(enrollmentQuery);
enrollmentQuery.is.mockReturnValue(enrollmentQuery);

jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(() => ({
    from: jest.fn((table: string) => (table === 'enrollments' ? enrollmentQuery : classQuery)),
  })),
}));

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: jest.fn().mockResolvedValue({
    authorized: true,
    profile: { id: 'teacher-1', email: 'teacher@example.com' },
    role: 'teacher',
  }),
}));

function createRequest(method: 'GET' | 'POST', search = '', body?: unknown) {
  const request: any = new Request(`http://localhost/api/attendance${search}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  request.nextUrl = {
    pathname: '/api/attendance',
    searchParams: new URLSearchParams(search.replace(/^\?/, '')),
  };
  return request;
}

describe('/api/attendance authorization', () => {
  const findAll = jest.fn();
  const getSummary = jest.fn();
  const create = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1', email: 'teacher@example.com' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    classQuery.select.mockReturnValue(classQuery);
    classQuery.eq.mockResolvedValue({ data: [{ id: 'class-1' }], error: null });
    enrollmentQuery.maybeSingle.mockResolvedValue({
      data: { student_id: '223e4567-e89b-12d3-a456-426614174000' },
      error: null,
    });
    findAll.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 50, totalPages: 0 });
    getSummary.mockResolvedValue({
      total: 0,
      present: 0,
      late: 0,
      absent: 0,
      excused: 0,
      attendanceRate: 0,
    });
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      findAll,
      getSummary,
      create,
    }));
    (canAccessClass as jest.Mock).mockResolvedValue(true);
  });

  it('limits an unfiltered teacher query to assigned classes', async () => {
    const response = await GET(createRequest('GET'), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(expect.objectContaining({ class_ids: ['class-1'] }));
    expect(getSummary).toHaveBeenCalledWith(expect.objectContaining({ class_ids: ['class-1'] }));
  });

  it('limits a custom operational role to assigned classes', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'coordinator-1', email: 'coordinator@example.com' },
      role: 'attendance_coordinator',
      isCustomOverride: true,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(createRequest('GET'), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(200);
    expect(classQuery.eq).toHaveBeenCalledWith('teacher_id', 'coordinator-1');
    expect(findAll).toHaveBeenCalledWith(expect.objectContaining({ class_ids: ['class-1'] }));
    expect(getSummary).toHaveBeenCalledWith(expect.objectContaining({ class_ids: ['class-1'] }));
  });

  it('requires attendance.view before using the service-role client', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'teacher-1', email: 'teacher@example.com' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(createRequest('GET'), { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.anything(), 'attendance.view');
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('rejects a teacher requesting an unassigned class', async () => {
    const response = await GET(
      createRequest('GET', '?class_id=123e4567-e89b-12d3-a456-426614174000'),
      {
        params: Promise.resolve({}),
      } as any
    );

    expect(response.status).toBe(403);
    expect(findAll).not.toHaveBeenCalled();
  });

  it('rejects creating attendance for an inaccessible class', async () => {
    (canAccessClass as jest.Mock).mockResolvedValue(false);
    const response = await POST(
      createRequest('POST', '', {
        student_id: '223e4567-e89b-12d3-a456-426614174000',
        class_id: '123e4567-e89b-12d3-a456-426614174000',
        date: '2026-10-29',
        status: 'present',
      }),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(403);
    expect(create).not.toHaveBeenCalled();
  });

  it('attributes a new attendance record to the authenticated user', async () => {
    create.mockResolvedValue({ id: 'attendance-1' });
    const payload = {
      student_id: '223e4567-e89b-12d3-a456-426614174000',
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2026-10-29',
      status: 'present',
    };

    const response = await POST(createRequest('POST', '', payload), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(enrollmentQuery.eq).toHaveBeenCalledWith('student_id', payload.student_id);
    expect(enrollmentQuery.lte).toHaveBeenCalledWith('enrollment_date', payload.date);
    expect(create).toHaveBeenCalledWith({ ...payload, marked_by: 'teacher-1' });
  });

  it('rejects attendance for a student outside the class roster on that date', async () => {
    enrollmentQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
    const payload = {
      student_id: '223e4567-e89b-12d3-a456-426614174000',
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2026-10-29',
      status: 'present',
    };

    const response = await POST(createRequest('POST', '', payload), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('fails safely when class enrollment cannot be verified', async () => {
    enrollmentQuery.maybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });
    const payload = {
      student_id: '223e4567-e89b-12d3-a456-426614174000',
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2026-10-29',
      status: 'present',
    };

    const response = await POST(createRequest('POST', '', payload), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(500);
    expect(create).not.toHaveBeenCalled();
  });

  it('allows assigned staff granted attendance.mark dynamically', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1', email: 'staff@example.com' },
      role: 'staff',
      isCustomOverride: true,
    } as Awaited<ReturnType<typeof getAuthContext>>);
    create.mockResolvedValue({ id: 'attendance-1' });
    const payload = {
      student_id: '223e4567-e89b-12d3-a456-426614174000',
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2026-10-29',
      status: 'present',
    };

    const response = await POST(createRequest('POST', '', payload), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(canAccessClass).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'staff-1', role: 'staff' },
      payload.class_id
    );
    expect(create).toHaveBeenCalledWith({ ...payload, marked_by: 'staff-1' });
  });

  it('rejects client-supplied attendance attribution', async () => {
    const response = await POST(
      createRequest('POST', '', {
        student_id: '223e4567-e89b-12d3-a456-426614174000',
        class_id: '123e4567-e89b-12d3-a456-426614174000',
        date: '2026-10-29',
        status: 'present',
        marked_by: '323e4567-e89b-12d3-a456-426614174000',
      }),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
});
