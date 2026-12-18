/**
 * @jest-environment node
 */
import { GET } from '@/app/api/announcements/route';
import { DELETE, PUT } from '@/app/api/admin/announcements/[id]/route';
import { POST } from '@/app/api/admin/announcements/route';
import { createServiceClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';
import { invalidateCache } from '@/lib/cache';

jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));

describe('GET /api/announcements error handling and caching', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await invalidateCache('announcements:');
  });

  function mockPublicAnnouncementsQuery(result: { data: unknown; error: unknown }) {
    const mockLimit = jest.fn().mockResolvedValue(result);
    const mockOrder = jest.fn().mockReturnValue({ limit: mockLimit });
    const mockOr = jest.fn().mockReturnValue({ order: mockOrder });
    const mockEq = jest.fn().mockReturnValue({ or: mockOr });
    const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = jest.fn().mockReturnValue({ select: mockSelect });
    jest.mocked(createServiceClient).mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof createServiceClient>);
    return { mockFrom };
  }

  it('returns 500 instead of empty list when Supabase query fails and does not cache failure', async () => {
    const { mockFrom } = mockPublicAnnouncementsQuery({
      data: null,
      error: { message: 'connection refused' },
    });

    const first = await GET(new Request('http://localhost/api/announcements?limit=3'));
    const body = await first.json();
    const second = await GET(new Request('http://localhost/api/announcements?limit=3'));

    expect(first.status).toBe(500);
    expect(second.status).toBe(500);
    expect(body.error).toBe('Failed to load announcements');
    expect(mockFrom).toHaveBeenCalledTimes(2);
  });

  it('caches public announcements and invalidates on admin announcement create/update/delete', async () => {
    const sample = [
      { id: 'a1', title: 'Lịch nghỉ lễ', content: null, type: 'info', published_at: null },
    ];
    const { mockFrom } = mockPublicAnnouncementsQuery({ data: sample, error: null });

    const first = await GET(new Request('http://localhost/api/announcements?limit=3'));
    const second = await GET(new Request('http://localhost/api/announcements?limit=3'));

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ data: sample });
    expect(mockFrom).toHaveBeenCalledTimes(1);

    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const mockInsertSingle = jest.fn().mockResolvedValue({ data: { id: 'a2' }, error: null });
    const mockSelectSingle = jest
      .fn()
      .mockResolvedValue({ data: { is_published: true }, error: null });
    const mockUpdateSingle = jest.fn().mockResolvedValue({ data: { id: 'a2' }, error: null });
    const mockDeleteMaybe = jest.fn().mockResolvedValue({ data: { id: 'a2' }, error: null });

    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => ({
        insert: jest
          .fn()
          .mockReturnValue({ select: jest.fn().mockReturnValue({ single: mockInsertSingle }) }),
        select: jest
          .fn()
          .mockReturnValue({ eq: jest.fn().mockReturnValue({ single: mockSelectSingle }) }),
        update: jest.fn().mockReturnValue({
          eq: jest
            .fn()
            .mockReturnValue({ select: jest.fn().mockReturnValue({ single: mockUpdateSingle }) }),
        }),
        delete: jest.fn().mockReturnValue({
          eq: jest
            .fn()
            .mockReturnValue({
              select: jest.fn().mockReturnValue({ maybeSingle: mockDeleteMaybe }),
            }),
        }),
      })),
    } as unknown as ReturnType<typeof createServiceClient>);

    await POST(
      new Request('http://localhost/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Thông báo mới' }),
      })
    );

    const refreshedQuery = mockPublicAnnouncementsQuery({ data: sample, error: null });
    await GET(new Request('http://localhost/api/announcements?limit=3'));
    expect(refreshedQuery.mockFrom).toHaveBeenCalledTimes(1);

    // PUT invalidates cache
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => ({
        select: jest
          .fn()
          .mockReturnValue({ eq: jest.fn().mockReturnValue({ single: mockSelectSingle }) }),
        update: jest.fn().mockReturnValue({
          eq: jest
            .fn()
            .mockReturnValue({ select: jest.fn().mockReturnValue({ single: mockUpdateSingle }) }),
        }),
      })),
    } as unknown as ReturnType<typeof createServiceClient>);
    await PUT(
      new Request('http://localhost/api/admin/announcements/a2', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Đã sửa' }),
      }),
      { params: Promise.resolve({ id: 'a2' }) }
    );

    const afterPutQuery = mockPublicAnnouncementsQuery({ data: sample, error: null });
    await GET(new Request('http://localhost/api/announcements?limit=3'));
    expect(afterPutQuery.mockFrom).toHaveBeenCalledTimes(1);

    // DELETE invalidates cache
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => ({
        delete: jest.fn().mockReturnValue({
          eq: jest
            .fn()
            .mockReturnValue({
              select: jest.fn().mockReturnValue({ maybeSingle: mockDeleteMaybe }),
            }),
        }),
      })),
    } as unknown as ReturnType<typeof createServiceClient>);
    await DELETE(new Request('http://localhost/api/admin/announcements/a2', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'a2' }),
    });

    const afterDeleteQuery = mockPublicAnnouncementsQuery({ data: sample, error: null });
    await GET(new Request('http://localhost/api/announcements?limit=3'));
    expect(afterDeleteQuery.mockFrom).toHaveBeenCalledTimes(1);
  });
});
