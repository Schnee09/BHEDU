/**
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/requests/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/repositories/StudentRequestRepository', () => ({
  studentRequestRepository: { findRequests: jest.fn() },
}));
jest.mock('@/lib/services/StudentRequestService', () => ({ studentRequestService: {} }));

const profileQuery = { select: jest.fn(), eq: jest.fn(), maybeSingle: jest.fn() };
const classQuery = { select: jest.fn(), eq: jest.fn() };

function request(search = '') {
  return new Request(`http://localhost/api/requests${search}`);
}

describe('GET /api/requests role scope', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'coordinator-1' },
      role: 'academic_coordinator',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createClientFromRequest).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'auth-1' } }, error: null }),
      },
    } as any);
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.maybeSingle.mockResolvedValue({
      data: { id: 'coordinator-1', user_id: 'auth-1', role: 'academic_coordinator' },
      error: null,
    });
    classQuery.select.mockReturnValue(classQuery);
    classQuery.eq.mockResolvedValue({ data: [{ id: 'class-1' }], error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => (table === 'profiles' ? profileQuery : classQuery)),
    } as any);
    jest.mocked(studentRequestRepository.findRequests).mockResolvedValue({ data: [], total: 0 });
  });

  it('scopes a custom operational role to assigned classes', async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(classQuery.eq).toHaveBeenCalledWith('teacher_id', 'coordinator-1');
    expect(studentRequestRepository.findRequests).toHaveBeenCalledWith(
      expect.objectContaining({ class_ids: ['class-1'] })
    );
  });

  it('rejects a requested class outside the custom role scope', async () => {
    const response = await GET(request('?class_id=class-2'));

    expect(response.status).toBe(403);
    expect(studentRequestRepository.findRequests).not.toHaveBeenCalled();
  });

  it('scopes parents to approved student links only', async () => {
    profileQuery.maybeSingle.mockResolvedValue({
      data: { id: 'parent-1', user_id: 'auth-1', role: 'parent' },
      error: null,
    });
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
      from: jest.fn((table: string) => (table === 'profiles' ? profileQuery : linkQuery)),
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
    expect(createClientFromRequest).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestRepository.findRequests).not.toHaveBeenCalled();
  });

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
    expect(createClientFromRequest).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
