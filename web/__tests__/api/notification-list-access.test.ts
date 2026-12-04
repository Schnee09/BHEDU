/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, PATCH } from '@/app/api/notifications/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

function request(method: 'GET' | 'PATCH') {
  return new NextRequest('http://localhost/api/notifications', { method });
}

describe('notification list session validation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'profile-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it.each([
    ['notification list', GET, 'GET' as const],
    ['mark all as read', PATCH, 'PATCH' as const],
  ])('rejects inactive accounts for %s before service access', async (_name, handler, method) => {
    const response = await handler(request(method));

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it.each(['?page=0', '?limit=101', '?is_read=yes'])(
    'rejects invalid notification filters before service access: %s',
    async (search) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: true,
        profile: { id: 'profile-1', is_active: true },
        role: 'student',
        user: { id: 'auth-1' },
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await GET(
        new NextRequest(`http://localhost/api/notifications${search}`, { method: 'GET' })
      );

      expect(response.status).toBe(400);
      expect(createServiceClient).not.toHaveBeenCalled();
    }
  );

  it('returns only fields needed by notification interfaces', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'profile-1', is_active: true },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const query = {
      select: jest.fn(),
      or: jest.fn(),
      order: jest.fn(),
      range: jest.fn(),
      eq: jest.fn(),
    };
    query.select.mockReturnValue(query);
    query.or.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.range.mockReturnValue(query);
    query.eq.mockResolvedValue({ data: [], count: 0, error: null });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => query),
    } as never);

    const response = await GET(
      new NextRequest('http://localhost/api/notifications?is_read=false', { method: 'GET' })
    );

    expect(response.status).toBe(200);
    expect(query.select).toHaveBeenCalledWith(
      'id, title, message, type, is_read, category, link, created_at',
      { count: 'exact' }
    );
    expect(query.eq).toHaveBeenCalledWith('is_read', false);
  });
});
