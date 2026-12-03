/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/curriculum-standards/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createClientFromRequest } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createClientFromRequest: jest.fn() }));

const query = {
  select: jest.fn(),
  order: jest.fn(),
  range: jest.fn(),
  eq: jest.fn(),
};

describe('GET /api/curriculum-standards pagination', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    query.select.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.range.mockResolvedValue({ data: [], count: 125, error: null });
    jest
      .mocked(getAuthContext)
      .mockResolvedValue({ authorized: true } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createClientFromRequest).mockReturnValue({
      from: jest.fn(() => query),
    } as any);
  });

  it('caps the page size and requests an exact total', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/curriculum-standards?page=-2&limit=100000')
    );

    expect(response.status).toBe(200);
    expect(query.select).toHaveBeenCalledWith(expect.any(String), { count: 'exact' });
    expect(query.range).toHaveBeenCalledWith(0, 99);
    await expect(response.json()).resolves.toMatchObject({
      pagination: { page: 1, limit: 100, total: 125, pages: 2 },
    });
  });

  it('uses safe defaults for malformed pagination values', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/curriculum-standards?page=nope&limit=1.5')
    );

    expect(response.status).toBe(200);
    expect(query.range).toHaveBeenCalledWith(0, 49);
  });
});
