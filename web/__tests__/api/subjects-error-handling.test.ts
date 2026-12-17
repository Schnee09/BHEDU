/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/subjects/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createClientFromRequest } from '@/lib/supabase/server';
import { clearCache } from '@/lib/cache';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));

describe('GET /api/subjects error handling', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await clearCache();
  });

  it('returns 500 and does not cache empty array when Supabase fails', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'user-1', role: 'staff' },
      role: 'staff',
    } as never);

    const order = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'database down' },
    });
    jest.mocked(createClientFromRequest).mockReturnValue({
      from: jest.fn(() => ({ select: jest.fn(() => ({ order })) })),
    } as never);

    const res = await GET(new NextRequest('http://localhost/api/subjects'));
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);

    // Ensure the failure was not cached as [] on subsequent recovery
    order.mockResolvedValueOnce({
      data: [{ id: 's1', name: 'Toán', code: 'TOAN', is_active: true }],
      error: null,
    });
    const retryRes = await GET(new NextRequest('http://localhost/api/subjects'));
    const retryJson = await retryRes.json();
    expect(retryRes.status).toBe(200);
    expect(retryJson.subjects).toHaveLength(1);
  });
});
