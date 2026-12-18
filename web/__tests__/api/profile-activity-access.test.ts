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

  it('returns 500 instead of empty array when audit_logs query fails', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'profile-1', is_active: true },
      role: 'student',
      user: { id: 'auth-1', email: 'student@example.com' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const mockLimit = jest.fn().mockReturnValue({
      or: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB unavailable' } }),
      eq: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB unavailable' } }),
    });
    const mockOrder = jest.fn().mockReturnValue({ limit: mockLimit });
    const mockSelect = jest.fn().mockReturnValue({ order: mockOrder });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue({ select: mockSelect }),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET(new Request('http://localhost/api/profile/activity'));
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.error).toBe('Failed to load profile activities');
  });
});
