/**
 * @jest-environment node
 */
import { DELETE } from '@/app/api/admin/teachers/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { NextRequest } from 'next/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const context = { params: Promise.resolve({ id: 'teacher-1' }) };

function mockDatabase(options: {
  activeClasses?: number;
  classError?: { message: string } | null;
  updateError?: { message: string } | null;
  deactivated?: { id: string } | null;
}) {
  const update = jest.fn(() => ({
    eq: () => ({
      select: () => ({
        maybeSingle: jest.fn().mockResolvedValue({
          data: options.deactivated === undefined ? { id: 'teacher-1' } : options.deactivated,
          error: options.updateError || null,
        }),
      }),
    }),
  }));
  const from = jest.fn((table: string) => {
    if (table === 'classes') {
      return {
        select: () => ({
          eq: () => ({
            eq: jest.fn().mockResolvedValue({
              count: options.activeClasses || 0,
              error: options.classError || null,
            }),
          }),
        }),
      };
    }
    return { update };
  });
  jest.mocked(createServiceClient).mockReturnValue({ from } as never);
  return { update };
}

describe('DELETE /api/admin/teachers/[id]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1', email: 'admin@example.com' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not deactivate a teacher while the active-class check fails', async () => {
    const { update } = mockDatabase({ classError: { message: 'database unavailable' } });

    const response = await DELETE(
      new NextRequest('http://localhost/api/admin/teachers/teacher-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(500);
    expect(update).not.toHaveBeenCalled();
  });

  it('returns conflict without updating a teacher assigned to active classes', async () => {
    const { update } = mockDatabase({ activeClasses: 2 });

    const response = await DELETE(
      new NextRequest('http://localhost/api/admin/teachers/teacher-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it('reports a failed profile update', async () => {
    mockDatabase({ updateError: { message: 'write failed' } });

    const response = await DELETE(
      new NextRequest('http://localhost/api/admin/teachers/teacher-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(500);
  });

  it('returns not found when no teacher profile was updated', async () => {
    mockDatabase({ deactivated: null });

    const response = await DELETE(
      new NextRequest('http://localhost/api/admin/teachers/teacher-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(404);
  });

  it('returns success only after the teacher profile is deactivated', async () => {
    mockDatabase({});

    const response = await DELETE(
      new NextRequest('http://localhost/api/admin/teachers/teacher-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(200);
  });
});
