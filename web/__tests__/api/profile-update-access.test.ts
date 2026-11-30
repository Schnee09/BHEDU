/**
 * @jest-environment node
 */
import { PATCH } from '@/app/api/profile/route';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

describe('profile update fields', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClientFromRequest).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'auth-1', email: 'user@example.com' } },
          error: null,
        }),
      },
    } as never);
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
});
