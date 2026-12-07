/**
 * @jest-environment node
 */
import { DELETE, PATCH, PUT } from '@/app/api/admin/semesters/[id]/route';
import { POST as ACTIVATE } from '@/app/api/admin/semesters/[id]/activate/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));

const context = { params: Promise.resolve({ id: 'semester-1' }) };

function request(method: 'PUT' | 'PATCH' | 'DELETE' | 'POST') {
  return new Request('http://localhost/api/admin/semesters/semester-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PUT' || method === 'PATCH' ? JSON.stringify({ name: 'Học kỳ 1' }) : undefined,
  });
}

describe('admin semester mutation authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when no authenticated profile is available', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PUT(request('PUT'), context);

    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'classes.manage');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it.each([
    ['PUT', PUT],
    ['PATCH', PATCH],
    ['DELETE', DELETE],
    ['ACTIVATE', ACTIVATE],
  ] as const)('returns 403 for %s without classes.manage', async (method, handler) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const requestMethod = method === 'ACTIVATE' ? 'POST' : method;
    const response = await handler(request(requestMethod), context);

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'classes.manage');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it.each([
    ['activates the selected semester', { id: 'semester-1', is_active: true }, null, 200],
    ['returns not found for a missing semester', null, null, 404],
    ['reports an atomic activation failure', null, { message: 'transaction failed' }, 500],
  ] as const)('%s', async (_name, semester, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const rpc = jest.fn().mockResolvedValue({ data: semester, error });
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { rpc },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await ACTIVATE(request('POST'), context);

    expect(response.status).toBe(expectedStatus);
    expect(rpc).toHaveBeenCalledWith('activate_semester_atomic', { p_id: 'semester-1' });
  });

  it.each([
    ['updates the selected semester', { id: 'semester-1', name: 'Học kỳ 1' }, null, 200],
    ['returns not found for a missing semester update', null, null, 404],
    ['reports an atomic semester update failure', null, { message: 'transaction failed' }, 500],
  ] as const)('%s', async (_name, semester, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const rpc = jest.fn().mockResolvedValue({ data: semester, error });
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { rpc },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await PATCH(request('PATCH'), context);

    expect(response.status).toBe(expectedStatus);
    expect(rpc).toHaveBeenCalledWith('update_semester_atomic', {
      p_id: 'semester-1',
      p_name: 'Học kỳ 1',
      p_code: null,
      p_start_date: null,
      p_end_date: null,
      p_is_active: null,
    });
  });

  it.each([
    ['deletes the selected semester', { id: 'semester-1' }, null, 200],
    ['returns not found for a missing semester deletion', null, null, 404],
    ['reports a semester deletion failure', null, { message: 'delete failed' }, 500],
  ] as const)('%s', async (_name, deletedSemester, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const maybeSingle = jest.fn().mockResolvedValue({ data: deletedSemester, error });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const eq = jest.fn().mockReturnValue({ select });
    const deleteQuery = jest.fn().mockReturnValue({ eq });
    const from = jest.fn().mockReturnValue({ delete: deleteQuery });
    jest.mocked(getDataClient).mockResolvedValue({
      supabase: { from },
    } as unknown as Awaited<ReturnType<typeof getDataClient>>);

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(from).toHaveBeenCalledWith('semesters');
    expect(eq).toHaveBeenCalledWith('id', 'semester-1');
    expect(select).toHaveBeenCalledWith('id');
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });
});
