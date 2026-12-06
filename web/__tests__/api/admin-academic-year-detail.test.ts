/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, GET, PATCH } from '@/app/api/admin/academic-years/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));

const context = { params: Promise.resolve({ id: 'year-1' }) };

function request(method: 'GET' | 'PATCH' | 'DELETE') {
  return new Request('http://localhost/api/admin/academic-years/year-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PATCH' ? JSON.stringify({ name: '2026-2027' }) : undefined,
  }) as NextRequest;
}

describe('/api/admin/academic-years/[id] authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires an authenticated profile for detail reads', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request('GET'), context);

    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'classes.view');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', GET, 'classes.view'],
    ['PATCH', PATCH, 'classes.manage'],
    ['DELETE', DELETE, 'classes.manage'],
  ] as const)(
    'returns 403 for %s without the required permission',
    async (method, handler, permission) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: { id: 'teacher-1' },
        role: 'teacher',
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await handler(request(method), context);

      expect(response.status).toBe(403);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), permission);
      expect(getDataClient).not.toHaveBeenCalled();
    }
  );

  it('updates an academic year through the atomic RPC', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const rpc = jest.fn().mockResolvedValue({
      data: { id: 'year-1', name: '2026-2027' },
      error: null,
    });
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { rpc },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await PATCH(request('PATCH'), context);

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('update_academic_year_atomic', {
      p_id: 'year-1',
      p_name: '2026-2027',
      p_start_date: null,
      p_end_date: null,
      p_is_current: null,
      p_terms: null,
    });
  });

  it('returns not found when the atomic RPC updates no year', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { rpc: jest.fn().mockResolvedValue({ data: null, error: null }) },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await PATCH(request('PATCH'), context);

    expect(response.status).toBe(404);
  });

  it('reports an atomic update failure', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: {
        rpc: jest.fn().mockResolvedValue({ data: null, error: { message: 'transaction failed' } }),
      },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await PATCH(request('PATCH'), context);

    expect(response.status).toBe(500);
  });

  it.each([
    ['deletes an existing academic year', { id: 'year-1' }, null, 200],
    ['returns not found for a missing academic year', null, null, 404],
    ['reports a database delete failure', null, { message: 'delete failed' }, 500],
  ] as const)('%s', async (_name, deleted, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const maybeSingle = jest.fn().mockResolvedValue({ data: deleted, error });
    const deleteYear = jest.fn(() => ({
      eq: () => ({ select: () => ({ maybeSingle }) }),
    }));
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { from: jest.fn(() => ({ delete: deleteYear })) },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(deleteYear).toHaveBeenCalledTimes(1);
  });
});
