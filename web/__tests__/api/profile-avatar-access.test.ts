/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, POST } from '@/app/api/profile/avatar/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn() },
}));

function request(method: 'POST' | 'DELETE') {
  return new NextRequest('http://localhost/api/profile/avatar', { method });
}

describe('profile avatar session validation', () => {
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
    ['upload', POST, 'POST' as const],
    ['delete', DELETE, 'DELETE' as const],
  ])(
    'rejects inactive accounts before attempting to %s an avatar',
    async (_name, handler, method) => {
      const response = await handler(request(method));

      expect(response.status).toBe(403);
      expect(createServiceClient).not.toHaveBeenCalled();
    }
  );
});
