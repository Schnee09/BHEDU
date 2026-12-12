/**
 * @jest-environment node
 */
import { POST } from '@/app/api/attendance/bulk/route';
import { canAccessClass } from '@/lib/auth/classAccess';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';

// Mock dependencies
jest.mock('@/lib/repositories/AttendanceRepository');
jest.mock('@/lib/auth/classAccess', () => ({
  canAccessClass: jest.fn(),
}));

// The route intentionally uses the service-role client after authorization.
// Keep this unit test isolated from deployment secrets and Supabase itself.
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));

// Mock auth guard to bypass 401
jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: jest.fn().mockResolvedValue({
    authorized: true,
    profile: { id: 'mock-user-id', email: 'test@example.com' },
    role: 'teacher', // valid role for the endpoint
  }),
}));

describe('POST /api/attendance/bulk', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (canAccessClass as jest.Mock).mockResolvedValue(true);
    const enrollmentQuery: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'in', 'lte', 'or']) {
      enrollmentQuery[method] = jest.fn(() => enrollmentQuery);
    }
    enrollmentQuery.is = jest.fn().mockResolvedValue({
      data: [{ student_id: '223e4567-e89b-12d3-a456-426614174000' }],
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => enrollmentQuery),
    } as never);
  });

  const createMockRequest = (body: any) => {
    const req: any = new Request('http://localhost/api/attendance/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    // Add nextUrl which apiHandler expects
    req.nextUrl = {
      pathname: '/api/attendance/bulk',
      searchParams: new URLSearchParams(),
    };
    return req;
  };

  it('rejects missing or invalid payload (Zod validation)', async () => {
    const req = createMockRequest({ invalidField: true });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('calls repository.createBulk and returns success for valid payload', async () => {
    const mockCreateBulk = jest.fn().mockResolvedValue({ count: 2 });
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      createBulk: mockCreateBulk,
    }));

    const req = createMockRequest({
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2023-10-01',
      records: [
        {
          student_id: '223e4567-e89b-12d3-a456-426614174000',
          status: 'present',
          notes: 'On time',
        },
      ],
    });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(mockCreateBulk).toHaveBeenCalledWith({
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2023-10-01',
      records: [
        {
          student_id: '223e4567-e89b-12d3-a456-426614174000',
          status: 'present',
          notes: 'On time',
        },
      ],
      marked_by: 'mock-user-id',
    });
    expect(canAccessClass).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'mock-user-id', role: 'teacher' },
      '123e4567-e89b-12d3-a456-426614174000'
    );
  });

  it('rejects a teacher who cannot access the requested class', async () => {
    (canAccessClass as jest.Mock).mockResolvedValue(false);
    const mockCreateBulk = jest.fn();
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      createBulk: mockCreateBulk,
    }));

    const req = createMockRequest({
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2023-10-01',
      records: [
        {
          student_id: '223e4567-e89b-12d3-a456-426614174000',
          status: 'present',
        },
      ],
    });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(403);
    expect(mockCreateBulk).not.toHaveBeenCalled();
  });

  it('rejects attempts to attribute attendance to another user', async () => {
    const mockCreateBulk = jest.fn();
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      createBulk: mockCreateBulk,
    }));

    const req = createMockRequest({
      class_id: '123e4567-e89b-12d3-a456-426614174000',
      date: '2023-10-01',
      marked_by: '323e4567-e89b-12d3-a456-426614174000',
      records: [
        {
          student_id: '223e4567-e89b-12d3-a456-426614174000',
          status: 'present',
        },
      ],
    });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);

    expect(res.status).toBe(400);
    expect(mockCreateBulk).not.toHaveBeenCalled();
  });

  it('requires an exception reason for a student outside the class roster', async () => {
    const enrollmentQuery: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'in', 'lte', 'or']) {
      enrollmentQuery[method] = jest.fn(() => enrollmentQuery);
    }
    enrollmentQuery.is = jest.fn().mockResolvedValue({ data: [], error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => enrollmentQuery),
    } as never);
    const mockCreateBulk = jest.fn();
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      createBulk: mockCreateBulk,
    }));

    const response: any = await POST(
      createMockRequest({
        class_id: '123e4567-e89b-12d3-a456-426614174000',
        date: '2023-10-01',
        records: [
          {
            student_id: '223e4567-e89b-12d3-a456-426614174000',
            status: 'present',
          },
        ],
      }),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(400);
    expect(mockCreateBulk).not.toHaveBeenCalled();
  });

  it('allows an explicitly documented attendance exception', async () => {
    const enrollmentQuery: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'in', 'lte', 'or']) {
      enrollmentQuery[method] = jest.fn(() => enrollmentQuery);
    }
    enrollmentQuery.is = jest.fn().mockResolvedValue({ data: [], error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => enrollmentQuery),
    } as never);
    const mockCreateBulk = jest.fn().mockResolvedValue({ count: 1 });
    (AttendanceRepository as jest.Mock).mockImplementation(() => ({
      createBulk: mockCreateBulk,
    }));

    const response: any = await POST(
      createMockRequest({
        class_id: '123e4567-e89b-12d3-a456-426614174000',
        date: '2023-10-01',
        records: [
          {
            student_id: '223e4567-e89b-12d3-a456-426614174000',
            status: 'present',
            enrollment_exception_reason: 'Học thử theo xác nhận của trung tâm',
          },
        ],
      }),
      { params: Promise.resolve({}) } as any
    );

    expect(response.status).toBe(200);
    expect(mockCreateBulk).toHaveBeenCalledWith(
      expect.objectContaining({
        records: [expect.objectContaining({ enrollment_exception_reason: expect.any(String) })],
      })
    );
  });
});
