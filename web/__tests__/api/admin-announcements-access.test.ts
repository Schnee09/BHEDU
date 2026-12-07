/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/admin/announcements/route';
import { DELETE, PUT } from '@/app/api/admin/announcements/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

type AnnouncementHandler = (request: NextRequest) => Promise<Response>;
const routeContext = { params: Promise.resolve({ id: 'announcement-1' }) };

const handlers: Array<[string, AnnouncementHandler, 'GET' | 'POST' | 'PUT' | 'DELETE']> = [
  ['announcement list', GET, 'GET'],
  ['announcement creation', POST, 'POST'],
  ['announcement update', (request) => PUT(request, routeContext), 'PUT'],
  ['announcement deletion', (request) => DELETE(request, routeContext), 'DELETE'],
];

function request(method: 'GET' | 'POST' | 'PUT' | 'DELETE') {
  const hasBody = method === 'POST' || method === 'PUT';
  return new NextRequest('http://localhost/api/admin/announcements', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: hasBody ? JSON.stringify({}) : undefined,
  });
}

describe('admin announcement authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each(handlers)('returns 401 for %s without a profile', async (_name, handler, method) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await handler(request(method));

    expect(response.status).toBe(401);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'announcements.manage');
  });

  it.each(handlers)(
    'returns 403 for %s without announcements.manage',
    async (_name, handler, method) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: { id: 'staff-1' },
        role: 'teacher',
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await handler(request(method));

      expect(response.status).toBe(403);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'announcements.manage');
    }
  );

  it.each([
    ['deletes an existing announcement', { id: 'announcement-1' }, null, 200],
    ['returns not found for a missing announcement', null, null, 404],
    ['reports an announcement deletion failure', null, { message: 'delete failed' }, 500],
  ] as const)('%s', async (_name, deletedAnnouncement, error, expectedStatus) => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    const maybeSingle = jest.fn().mockResolvedValue({ data: deletedAnnouncement, error });
    const select = jest.fn().mockReturnValue({ maybeSingle });
    const eq = jest.fn().mockReturnValue({ select });
    const deleteQuery = jest.fn().mockReturnValue({ eq });
    const from = jest.fn().mockReturnValue({ delete: deleteQuery });
    jest
      .mocked(createServiceClient)
      .mockReturnValue({ from } as unknown as ReturnType<typeof createServiceClient>);

    const response = await DELETE(request('DELETE'), routeContext);

    expect(response.status).toBe(expectedStatus);
    expect(from).toHaveBeenCalledWith('announcements');
    expect(eq).toHaveBeenCalledWith('id', 'announcement-1');
    expect(select).toHaveBeenCalledWith('id');
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });
});
