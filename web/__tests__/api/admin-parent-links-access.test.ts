/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { DELETE, GET, PATCH, POST } from '@/app/api/admin/parent-links/route';
import { getAuthContext } from '@/lib/auth/guard';
import { linkService } from '@/lib/services/linkService';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/services/linkService', () => ({
  linkService: {
    getLinks: jest.fn(),
    createDirectLink: jest.fn(),
    updateLinkStatus: jest.fn(),
    revokeLink: jest.fn(),
  },
}));
jest.mock('@/lib/notifications/academicAlerts', () => ({
  notifyParentLinkDecision: jest.fn().mockResolvedValue(undefined),
}));

const linkId = '11111111-1111-4111-8111-111111111111';
const parentId = '22222222-2222-4222-8222-222222222222';
const studentId = '33333333-3333-4333-8333-333333333333';

function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE') {
  if (method === 'DELETE') {
    return new NextRequest(`http://localhost/api/admin/parent-links?id=${linkId}`, {
      method: 'DELETE',
    });
  }
  return new NextRequest('http://localhost/api/admin/parent-links', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body:
      method === 'PATCH'
        ? JSON.stringify({ id: linkId, status: 'approved' })
        : method === 'POST'
          ? JSON.stringify({ parent_id: parentId, student_id: studentId, relationship: 'parent' })
          : undefined,
  });
}

describe('admin parent link authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires the dedicated view permission', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(request('GET'));

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'parent_links.view');
    expect(linkService.getLinks).not.toHaveBeenCalled();
  });

  it('requires the dedicated approval permission', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await PATCH(request('PATCH'));

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'parent_links.approve');
    expect(linkService.updateLinkStatus).not.toHaveBeenCalled();
  });

  it('records the authenticated reviewer when approving a request', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1', email: 'admin@bhedu.vn' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(linkService.updateLinkStatus).mockResolvedValue({
      id: linkId,
      status: 'approved',
    } as never);

    const response = await PATCH(request('PATCH'));

    expect(response.status).toBe(200);
    expect(linkService.updateLinkStatus).toHaveBeenCalledWith(
      { id: linkId, status: 'approved' },
      'admin-1'
    );
  });

  it('requires parent_links.approve to create a direct link', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await POST(request('POST'));

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'parent_links.approve');
    expect(linkService.createDirectLink).not.toHaveBeenCalled();
  });

  it('creates a direct approved link and records the reviewer', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1', email: 'admin@bhedu.vn' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(linkService.createDirectLink).mockResolvedValue({
      id: linkId,
      parent_id: parentId,
      student_id: studentId,
      status: 'approved',
      student: { full_name: 'Nguyễn Văn A' },
    } as never);

    const response = await POST(request('POST'));

    expect(response.status).toBe(201);
    expect(linkService.createDirectLink).toHaveBeenCalledWith(
      { parent_id: parentId, student_id: studentId, relationship: 'parent' },
      'admin-1'
    );
  });

  it('requires parent_links.approve to revoke a link', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'staff-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await DELETE(request('DELETE'));

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(NextRequest), 'parent_links.approve');
    expect(linkService.revokeLink).not.toHaveBeenCalled();
  });

  it('revokes an existing link when authorized', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1', email: 'admin@bhedu.vn' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(linkService.revokeLink).mockResolvedValue({
      id: linkId,
      status: 'revoked',
    } as never);

    const response = await DELETE(request('DELETE'));

    expect(response.status).toBe(200);
    expect(linkService.revokeLink).toHaveBeenCalledWith(linkId, 'admin-1');
  });
});
