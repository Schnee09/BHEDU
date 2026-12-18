/**
 * @jest-environment node
 */
import { GET } from '@/app/api/announcements/route';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

describe('GET /api/announcements error handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 500 instead of empty list when Supabase query fails', async () => {
    const mockLimit = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'connection refused' },
    });
    const mockOrder = jest.fn().mockReturnValue({ limit: mockLimit });
    const mockOr = jest.fn().mockReturnValue({ order: mockOrder });
    const mockEq = jest.fn().mockReturnValue({ or: mockOr });
    const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn().mockReturnValue({ select: mockSelect }),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET(new Request('http://localhost/api/announcements?limit=3'));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toBe('Failed to load announcements');
  });
});
