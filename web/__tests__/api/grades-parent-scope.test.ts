/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/grades/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

function request() {
  return new NextRequest('http://localhost/api/grades?page=1&limit=20');
}

function authorizeParent() {
  jest.mocked(getAuthContext).mockResolvedValue({
    authorized: true,
    profile: { id: 'parent-1', email: 'parent@example.com' },
    role: 'parent',
  } as Awaited<ReturnType<typeof getAuthContext>>);
}

function createQueries(linkResult: { data: unknown; error: unknown }) {
  let linkEqCalls = 0;
  const linkQuery: Record<string, jest.Mock> = {
    select: jest.fn(),
    eq: jest.fn(),
  };
  linkQuery.select!.mockReturnValue(linkQuery);
  linkQuery.eq!.mockImplementation(() => {
    linkEqCalls++;
    return linkEqCalls === 2 ? Promise.resolve(linkResult) : linkQuery;
  });

  const gradeQuery: Record<string, jest.Mock> = {};
  for (const method of ['select', 'is', 'eq', 'in', 'gte', 'order']) {
    gradeQuery[method] = jest.fn(() => gradeQuery);
  }
  gradeQuery.range = jest.fn().mockResolvedValue({ data: [], error: null, count: 0 });

  jest.mocked(createServiceClient).mockReturnValue({
    from: jest.fn((table: string) => (table === 'parent_student_links' ? linkQuery : gradeQuery)),
  } as never);

  return { gradeQuery };
}

describe('GET /api/grades parent scope', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authorizeParent();
  });

  it('filters grades using all approved linked student IDs', async () => {
    const { gradeQuery } = createQueries({
      data: [{ student_id: 'student-1' }, { student_id: 'student-2' }],
      error: null,
    });

    const response = await GET(request(), { params: Promise.resolve({}) });

    expect(response.status).toBe(200);
    expect(gradeQuery.in).toHaveBeenCalledWith('student_id', ['student-1', 'student-2']);
    expect(gradeQuery.eq).not.toHaveBeenCalledWith(
      'student_id',
      expect.arrayContaining(['student-1'])
    );
  });

  it('does not return an empty result when linked-student verification fails', async () => {
    const { gradeQuery } = createQueries({
      data: null,
      error: { message: 'links unavailable' },
    });

    const response = await GET(request(), { params: Promise.resolve({}) });

    expect(response.status).toBe(500);
    expect(gradeQuery.select).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to verify students linked to parent:',
      expect.objectContaining({ message: 'links unavailable' })
    );
  });
});
