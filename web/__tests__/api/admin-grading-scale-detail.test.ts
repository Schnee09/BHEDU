/** @jest-environment node */
import { NextRequest } from 'next/server';
import { DELETE, GET, PATCH } from '@/app/api/admin/grading-scales/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));

const context = { params: Promise.resolve({ id: 'scale-1' }) };
const request = (method: 'GET' | 'PATCH' | 'DELETE') =>
  new Request('http://localhost/api/admin/grading-scales/scale-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PATCH' ? JSON.stringify({ name: 'Thang điểm mới' }) : undefined,
  }) as NextRequest;

describe('/api/admin/grading-scales/[id] authorization', () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => consoleError.mockRestore());

  it('requires an authenticated profile for detail reads', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await GET(request('GET'), context);
    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'grades.view');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', GET, 'grades.view'],
    ['PATCH', PATCH, 'grades.manage'],
    ['DELETE', DELETE, 'grades.manage'],
  ] as const)('returns 403 for %s without %s', async (method, handler, permission) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const response = await handler(request(method), context);
    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), permission);
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it.each([
    ['updates the selected grading scale', { id: 'scale-1' }, null, 200],
    ['returns not found for a missing grading scale', null, null, 404],
    ['reports an atomic grading scale update failure', null, { message: 'failed' }, 500],
  ] as const)('%s', async (_name, gradingScale, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const rpc = jest.fn().mockResolvedValue({ data: gradingScale, error });
    jest
      .mocked(getDataClient)
      .mockResolvedValue({ supabase: { rpc } } as unknown as Awaited<
        ReturnType<typeof getDataClient>
      >);
    const response = await PATCH(request('PATCH'), context);
    expect(response.status).toBe(expectedStatus);
    expect(rpc).toHaveBeenCalledWith('update_grading_scale_atomic', {
      p_id: 'scale-1',
      p_name: 'Thang điểm mới',
      p_description: null,
      p_scale: null,
      p_is_default: null,
    });
  });

  it.each([
    ['deletes a non-default grading scale', 'deleted', null, 200],
    ['returns not found for a missing grading scale deletion', 'not_found', null, 404],
    ['protects the default grading scale', 'default_protected', null, 400],
    ['rejects an unexpected deletion result', 'unexpected', null, 500],
    ['reports an atomic grading scale deletion failure', null, { message: 'failed' }, 500],
  ] as const)('%s', async (_name, deletionResult, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const rpc = jest.fn().mockResolvedValue({ data: deletionResult, error });
    jest
      .mocked(getDataClient)
      .mockResolvedValue({ supabase: { rpc } } as unknown as Awaited<
        ReturnType<typeof getDataClient>
      >);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(rpc).toHaveBeenCalledWith('delete_grading_scale_atomic', { p_id: 'scale-1' });
  });
});
