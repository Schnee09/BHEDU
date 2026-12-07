/** @jest-environment node */
import { GET, POST } from '@/app/api/admin/grading-scales/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));

const rpc = jest.fn();
const request = (method: 'GET' | 'POST', body?: unknown) =>
  new Request('http://localhost/api/admin/grading-scales', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/admin/grading-scales', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    rpc.mockResolvedValue({ data: { id: 'scale-1' }, error: null });
    jest
      .mocked(getDataClient)
      .mockResolvedValue({ supabase: { rpc } } as unknown as Awaited<
        ReturnType<typeof getDataClient>
      >);
  });

  it('returns 401 when no authenticated profile is available', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await GET(request('GET'));
    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'grades.view');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('returns 403 when the profile lacks grade access', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await GET(request('GET'));
    expect(response.status).toBe(403);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('creates a grading scale atomically for the authenticated profile', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await POST(
      request('POST', {
        name: 'Thang điểm 10',
        description: 'Thang điểm mặc định',
        scale: [{ min: 0, max: 10 }],
      })
    );
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('create_grading_scale_atomic', {
      p_name: 'Thang điểm 10',
      p_description: 'Thang điểm mặc định',
      p_scale: [{ min: 0, max: 10 }],
      p_is_default: false,
      p_created_by: 'admin-1',
    });
  });

  it('reports an atomic creation failure', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    rpc.mockResolvedValue({ data: null, error: { message: 'transaction failed' } });
    const response = await POST(
      request('POST', {
        name: 'Thang điểm mới',
        scale: [{ min: 0, max: 10 }],
        is_default: true,
      })
    );
    expect(response.status).toBe(500);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
