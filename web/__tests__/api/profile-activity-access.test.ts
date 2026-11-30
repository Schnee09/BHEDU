/**
 * @jest-environment node
 */
import { GET } from '@/app/api/profile/activity/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn() },
}));

describe('profile activity session validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects an inactive profile before accessing audit logs', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'profile-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(new Request('http://localhost/api/profile/activity'));

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
