/**
 * @jest-environment node
 */
import { GET } from '@/app/api/auth/me/route';
import { getAuthContext } from '@/lib/auth/guard';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));

describe('GET /api/auth/me', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects an inactive account', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'profile-1', is_active: false },
      role: 'student',
      user: { id: 'auth-1' },
      reason: 'Unauthorized: account disabled',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(new Request('http://localhost/api/auth/me'));

    expect(response.status).toBe(403);
  });

  it('returns only the authenticated profile identity fields', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: {
        id: 'profile-1',
        email: 'student@example.com',
        full_name: 'Nguyen Van A',
        role: 'student',
        is_active: true,
      },
      role: 'student',
      user: { id: 'auth-1', email: 'auth@example.com' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(new Request('http://localhost/api/auth/me'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.user).toEqual({
      id: 'profile-1',
      auth_user_id: 'auth-1',
      email: 'student@example.com',
      full_name: 'Nguyen Van A',
      role: 'student',
      is_active: true,
    });
  });
});
