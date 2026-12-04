/**
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/requests/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';
import { studentRequestService } from '@/lib/services/StudentRequestService';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/repositories/StudentRequestRepository', () => ({
  studentRequestRepository: { findRequests: jest.fn() },
}));
jest.mock('@/lib/services/StudentRequestService', () => ({
  studentRequestService: { submitRequest: jest.fn() },
}));

const classQuery = { select: jest.fn(), eq: jest.fn() };
const ASSIGNED_CLASS_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_CLASS_ID = '22222222-2222-4222-8222-222222222222';

function request(search = '') {
  return new Request(`http://localhost/api/requests${search}`);
}

describe('GET /api/requests role scope', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'coordinator-1', role: 'academic_coordinator' },
      role: 'academic_coordinator',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    classQuery.select.mockReturnValue(classQuery);
    classQuery.eq.mockResolvedValue({ data: [{ id: ASSIGNED_CLASS_ID }], error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => classQuery),
    } as any);
    jest.mocked(studentRequestRepository.findRequests).mockResolvedValue({ data: [], total: 0 });
  });

  it('scopes a custom operational role to assigned classes', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(classQuery.eq).toHaveBeenCalledWith('teacher_id', 'coordinator-1');
    expect(studentRequestRepository.findRequests).toHaveBeenCalledWith(
      expect.objectContaining({ class_ids: [ASSIGNED_CLASS_ID] })
    );
  });

  it('rejects a requested class outside the custom role scope', async () => {
    const response = await GET(request(`?class_id=${OTHER_CLASS_ID}`));

    expect(response.status).toBe(403);
    expect(studentRequestRepository.findRequests).not.toHaveBeenCalled();
  });

  it('scopes parents to approved student links only', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1', role: 'parent' },
      role: 'parent',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const linkQuery = {
      select: jest.fn(),
      eq: jest.fn(),
    };
    linkQuery.select.mockReturnValue(linkQuery);
    linkQuery.eq.mockReturnValueOnce(linkQuery).mockResolvedValueOnce({
      data: [{ student_id: 'student-1' }],
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => linkQuery),
    } as any);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(linkQuery.eq).toHaveBeenNthCalledWith(1, 'parent_id', 'parent-1');
    expect(linkQuery.eq).toHaveBeenNthCalledWith(2, 'status', 'approved');
    expect(studentRequestRepository.findRequests).toHaveBeenCalledWith(
      expect.objectContaining({ student_ids: ['student-1'] })
    );
  });

  it('rejects inactive profiles before querying requests', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestRepository.findRequests).not.toHaveBeenCalled();
  });

  it.each(['?limit=101', '?offset=-1', '?status=unknown', '?class_id=not-a-uuid'])(
    'rejects invalid list filters before creating a service client: %s',
    async (search) => {
      const response = await GET(request(search));

      expect(response.status).toBe(400);
      expect(createServiceClient).not.toHaveBeenCalled();
      expect(studentRequestRepository.findRequests).not.toHaveBeenCalled();
    }
  );

  it('rejects inactive profiles before parsing or submitting a request', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await POST(new Request('http://localhost/api/requests', { method: 'POST' }));

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('submits a request using the identity already validated by the guard', async () => {
    const studentId = '11111111-1111-4111-8111-111111111111';
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: studentId, role: 'student' },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createServiceClient).mockReturnValue({} as never);
    jest
      .mocked(studentRequestService.submitRequest)
      .mockResolvedValue({ id: 'request-1' } as never);

    const response = await POST(
      new Request('http://localhost/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          request_type: 'leave_absence',
          reason: 'Xin nghi vi bi om',
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(studentRequestService.submitRequest).toHaveBeenCalledWith(
      expect.objectContaining({ student_id: studentId, parent_id: null })
    );
  });

  it('rejects invalid request dates before creating a service client', async () => {
    const studentId = '11111111-1111-4111-8111-111111111111';
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: studentId, role: 'student' },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await POST(
      new Request('http://localhost/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          request_type: 'leave_absence',
          request_date: '2026-02-30',
          reason: 'Xin nghỉ vì bị ốm',
        }),
      })
    );

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestService.submitRequest).not.toHaveBeenCalled();
  });
});
