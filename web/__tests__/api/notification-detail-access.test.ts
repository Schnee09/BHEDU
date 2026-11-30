/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, PATCH } from '@/app/api/notifications/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const context = { params: Promise.resolve({ id: 'notification-1' }) };

function request(method: 'PATCH' | 'DELETE') {
  return new NextRequest('http://localhost/api/notifications/notification-1', { method });
}

describe('notification detail session validation', () => {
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
    ['mark as read', PATCH, 'PATCH' as const],
    ['delete', DELETE, 'DELETE' as const],
  ])('rejects inactive accounts before attempting to %s', async (_name, handler, method) => {
    const response = await handler(request(method), context);

    expect(response.status).toBe(403);
    expect(createServiceClient).not.toHaveBeenCalled();
  });
});
