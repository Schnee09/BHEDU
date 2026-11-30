/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/student/grades/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { GradeRepository } from '@/lib/repositories/GradeRepository';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/repositories/GradeRepository', () => ({ GradeRepository: jest.fn() }));

describe('student grade pagination', () => {
  const findAll = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'student-1', role: 'student' },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createServiceClient).mockReturnValue({} as never);
    jest.mocked(GradeRepository).mockImplementation(() => ({ findAll }) as never);
    findAll.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 100 });
  });

  it('clamps negative pages and oversized page sizes', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/student/grades?page=-3&pageSize=999'),
      { params: Promise.resolve({}) }
    );

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({ student_id: 'student-1', page: 1, pageSize: 100 })
    );
  });

  it('uses defaults for malformed pagination values', async () => {
    await GET(new NextRequest('http://localhost/api/student/grades?page=abc&pageSize=2.5'), {
      params: Promise.resolve({}),
    });

    expect(findAll).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 50 }));
  });
});
