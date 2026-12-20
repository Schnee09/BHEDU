import { fetchAllPaginated } from '../paginateClient';
import { apiFetch } from '../client';

jest.mock('../client', () => ({
  apiFetch: jest.fn(),
}));

function mockPageResponse(body: unknown, ok = true) {
  return {
    ok,
    json: async () => body,
  } as Response;
}

describe('fetchAllPaginated', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns items from a single page without extra requests', async () => {
    jest.mocked(apiFetch).mockResolvedValueOnce(
      mockPageResponse({
        success: true,
        data: [{ id: 's1' }, { id: 's2' }],
        pagination: { page: 1, pageSize: 100, total: 2, totalPages: 1 },
      })
    );

    const items = await fetchAllPaginated<{ id: string }>('/api/admin/users?role=student');

    expect(items).toEqual([{ id: 's1' }, { id: 's2' }]);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/api/admin/users?role=student&page=1&limit=100');
  });

  it('fetches all pages for 467 records with limit=100 and deduplicates by id', async () => {
    const makeUsers = (start: number, count: number) =>
      Array.from({ length: count }, (_, idx) => ({ id: `u-${start + idx}` }));

    jest.mocked(apiFetch).mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const page = Number(url.searchParams.get('page'));
      const limit = Number(url.searchParams.get('limit'));
      expect(limit).toBe(100);
      expect(url.searchParams.get('role')).toBe('student');

      if (page === 1) {
        return mockPageResponse({
          data: makeUsers(0, 100),
          pagination: { page: 1, pageSize: 100, total: 467, totalPages: 5 },
        });
      }
      if (page >= 2 && page <= 4) {
        const start = (page - 1) * 100;
        const pageItems = makeUsers(start, 100);
        if (page === 2) {
          pageItems[0] = { id: 'u-99' }; // duplicate of page 1 tail
        }
        return mockPageResponse({
          data: pageItems,
          pagination: { page, pageSize: 100, total: 467, totalPages: 5 },
        });
      }
      return mockPageResponse({
        data: makeUsers(400, 67),
        pagination: { page: 5, pageSize: 100, total: 467, totalPages: 5 },
      });
    });

    const items = await fetchAllPaginated<{ id: string }>('/api/admin/users?role=student', {
      pageSize: 1000, // should clamp to 100
    });

    expect(apiFetch).toHaveBeenCalledTimes(5);
    expect(items).toHaveLength(466);
    expect(items[0]).toEqual({ id: 'u-0' });
    expect(items[items.length - 1]).toEqual({ id: 'u-466' });
  });

  it('stops on short page when totalPages metadata is absent', async () => {
    jest
      .mocked(apiFetch)
      .mockResolvedValueOnce(
        mockPageResponse({
          users: Array.from({ length: 2 }, (_, i) => ({ id: `p1-${i}` })),
        })
      )
      .mockResolvedValueOnce(
        mockPageResponse({
          users: [{ id: 'p2-0' }],
        })
      );

    const items = await fetchAllPaginated<{ id: string }>('/api/admin/users', { pageSize: 2 });

    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(items).toEqual([{ id: 'p1-0' }, { id: 'p1-1' }, { id: 'p2-0' }]);
  });

  it('returns an empty array when the first page request fails', async () => {
    jest.mocked(apiFetch).mockResolvedValueOnce(mockPageResponse({}, false));

    const items = await fetchAllPaginated('/api/admin/users?role=student');

    expect(items).toEqual([]);
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
