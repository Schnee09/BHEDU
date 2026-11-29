/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/notifications/unread-count/route';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));

describe('notification unread count', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('counts notifications addressed to either the profile or auth user id', async () => {
    jest.mocked(createClientFromRequest).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'auth-1', email: 'user@example.com' } },
          error: null,
        }),
      },
    } as never);

    const profileQuery = {
      select: jest.fn(),
      eq: jest.fn(),
      maybeSingle: jest.fn(),
    };
    profileQuery.select.mockReturnValue(profileQuery);
    profileQuery.eq.mockReturnValue(profileQuery);
    profileQuery.maybeSingle.mockResolvedValue({ data: { id: 'profile-1' }, error: null });

    const notificationQuery = {
      select: jest.fn(),
      or: jest.fn(),
      eq: jest.fn(),
    };
    notificationQuery.select.mockReturnValue(notificationQuery);
    notificationQuery.or.mockReturnValue(notificationQuery);
    notificationQuery.eq.mockResolvedValue({ count: 4, error: null });

    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => (table === 'profiles' ? profileQuery : notificationQuery)),
    } as never);

    const response = await GET(new NextRequest('http://localhost/api/notifications/unread-count'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(notificationQuery.or).toHaveBeenCalledWith('user_id.eq.profile-1,user_id.eq.auth-1');
    expect(notificationQuery.eq).toHaveBeenCalledWith('is_read', false);
    expect(body.count).toBe(4);
  });
});
