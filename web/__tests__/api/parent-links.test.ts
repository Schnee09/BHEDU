/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/parent/links/route';
import { getAuthContext } from '@/lib/auth/guard';
import { linkService } from '@/lib/services/linkService';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/services/linkService', () => ({
  linkService: {
    getLinks: jest.fn(),
    requestLink: jest.fn(),
  },
}));

describe('GET /api/parent/links', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1', email: 'parent@example.com' },
      role: 'parent',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(linkService.getLinks).mockResolvedValue({
      links: [{ id: 'link-6' }],
      total: 12,
      page: 2,
      pageSize: 5,
    } as never);
  });

  it('returns the actual pagination used by the link service', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/parent/links?page=2&pageSize=5'),
      { params: Promise.resolve({}) }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(linkService.getLinks).toHaveBeenCalledWith({
      parentId: 'parent-1',
      page: 2,
      pageSize: 5,
    });
    expect(body.pagination).toEqual({ page: 2, pageSize: 5, total: 12, totalPages: 3 });
  });

  it('bounds the requested page size', async () => {
    jest.mocked(linkService.getLinks).mockResolvedValue({
      links: [],
      total: 0,
      page: 1,
      pageSize: 100,
    });

    await GET(new NextRequest('http://localhost/api/parent/links?page=0&limit=500'), {
      params: Promise.resolve({}),
    });

    expect(linkService.getLinks).toHaveBeenCalledWith({
      parentId: 'parent-1',
      page: 1,
      pageSize: 100,
    });
  });
});
