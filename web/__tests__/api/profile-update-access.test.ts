/**
 * @jest-environment node
 */
import { GET, PATCH } from '@/app/api/profile/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

describe('profile update fields', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'profile-1' },
      role: 'student',
      user: { id: 'auth-1', email: 'user@example.com' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it('rejects direct photo_url updates before creating a service client', async () => {
    const request = new Request('http://localhost/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        full_name: 'Nguyen Van A',
        photo_url: 'https://untrusted.example/avatar.png',
      }),
    });

    const response = await PATCH(request);

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it.each([
    ['read', GET, 'GET' as const],
    ['update', PATCH, 'PATCH' as const],
  ])(
    'rejects inactive profiles before attempting to %s the profile',
    async (_name, handler, method) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: { id: 'profile-1', is_active: false },
        role: 'student',
        user: { id: 'auth-1' },
        reason: 'Unauthorized: account disabled',
      } as Awaited<ReturnType<typeof getAuthContext>>);
      const request = new Request('http://localhost/api/profile', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PATCH' ? JSON.stringify({ full_name: 'Nguyen Van A' }) : undefined,
      });

      const response = await handler(request);

      expect(response.status).toBe(403);
      expect(createServiceClient).not.toHaveBeenCalled();
    }
  );

  it('reports an audit insert error without failing the profile update', async () => {
    const updated = {
      id: 'profile-1',
      full_name: 'Nguyen Van A',
      phone: null,
      address: null,
      date_of_birth: null,
      personal_email: null,
    };
    const auditError = { message: 'audit unavailable' };
    const maybeSingle = jest.fn().mockResolvedValue({ data: updated, error: null });
    const insertAudit = jest.fn().mockResolvedValue({ error: auditError });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'audit_logs') return { insert: insertAudit };
        return {
          update: () => ({
            eq: () => ({ select: () => ({ maybeSingle }) }),
          }),
        };
      }),
    } as never);

    const response = await PATCH(
      new Request('http://localhost/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: 'Nguyen Van A' }),
      })
    );

    expect(response.status).toBe(200);
    expect(logger.warn).toHaveBeenCalledWith('Failed to record profile update audit log', {
      auditErr: auditError,
    });
  });
});
