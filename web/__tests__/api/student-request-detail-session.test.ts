/**
 * @jest-environment node
 */
import { PATCH } from '@/app/api/requests/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';
import { studentRequestService } from '@/lib/services/StudentRequestService';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/repositories/StudentRequestRepository', () => ({
  studentRequestRepository: { findById: jest.fn() },
}));
jest.mock('@/lib/services/StudentRequestService', () => ({
  studentRequestService: { reviewRequest: jest.fn() },
}));

describe('student request detail session validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects an inactive profile before reading the request', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1', is_active: false },
      role: 'staff',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PATCH(
      new Request('http://localhost/api/requests/request-1', { method: 'PATCH' }),
      { params: Promise.resolve({ id: 'request-1' }) }
    );

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestRepository.findById).not.toHaveBeenCalled();
  });

  it('allows a student to cancel their own pending request using the guarded identity', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'student-1', role: 'student' },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createServiceClient).mockReturnValue({} as never);
    jest.mocked(studentRequestRepository.findById).mockResolvedValue({
      id: 'request-1',
      student_id: 'student-1',
      parent_id: null,
      class_id: null,
      status: 'pending',
    } as never);
    jest.mocked(studentRequestService.reviewRequest).mockResolvedValue({
      id: 'request-1',
      status: 'cancelled',
    } as never);

    const response = await PATCH(
      new Request('http://localhost/api/requests/request-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      }),
      { params: Promise.resolve({ id: 'request-1' }) }
    );

    expect(response.status).toBe(200);
    expect(studentRequestService.reviewRequest).toHaveBeenCalledWith(
      'request-1',
      expect.objectContaining({ status: 'cancelled', reviewer_id: 'student-1' })
    );
  });

  it('rejects oversized reviewer notes before reading the request', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1', role: 'staff' },
      role: 'staff',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PATCH(
      new Request('http://localhost/api/requests/request-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'approved', reviewer_note: 'a'.repeat(2_001) }),
      }),
      { params: Promise.resolve({ id: 'request-1' }) }
    );

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestRepository.findById).not.toHaveBeenCalled();
  });
});
