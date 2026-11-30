/**
 * @jest-environment node
 */
import { PATCH } from '@/app/api/requests/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';
import { studentRequestRepository } from '@/lib/repositories/StudentRequestRepository';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/repositories/StudentRequestRepository', () => ({
  studentRequestRepository: { findById: jest.fn() },
}));
jest.mock('@/lib/services/StudentRequestService', () => ({
  studentRequestService: { reviewRequest: jest.fn() },
}));

describe('student request detail session validation', () => {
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
    expect(createClientFromRequest).not.toHaveBeenCalled();
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(studentRequestRepository.findById).not.toHaveBeenCalled();
  });
});
