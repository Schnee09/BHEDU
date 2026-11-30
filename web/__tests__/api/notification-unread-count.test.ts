/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/notifications/unread-count/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));

describe('notification unread count', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'profile-1' },
      role: 'student',
      user: { id: 'auth-1', email: 'user@example.com' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it('counts notifications addressed to either the profile or auth user id', async () => {
    const notificationQuery = {
      select: jest.fn(),
      or: jest.fn(),
      eq: jest.fn(),
    };
    notificationQuery.select.mockReturnValue(notificationQuery);
    notificationQuery.or.mockReturnValue(notificationQuery);
    notificationQuery.eq.mockResolvedValue({ count: 4, error: null });

    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => notificationQuery),
    } as never);

    const response = await GET(new NextRequest('http://localhost/api/notifications/unread-count'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(notificationQuery.or).toHaveBeenCalledWith('user_id.eq.profile-1,user_id.eq.auth-1');
    expect(notificationQuery.eq).toHaveBeenCalledWith('is_read', false);
    expect(body.count).toBe(4);
  });

  it('rejects an inactive profile before creating the service client', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'profile-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(new NextRequest('http://localhost/api/notifications/unread-count'));

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
