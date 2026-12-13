/**
 * @jest-environment node
 */
import { GET } from '@/app/api/student/attendance/route';
import { NextRequest } from 'next/server';
import { getAuthContext } from '@/lib/auth/guard';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/repositories/AttendanceRepository', () => ({
  AttendanceRepository: jest.fn(),
}));

function request(search = '') {
  return new NextRequest(`http://localhost/api/student/attendance${search}`);
}

describe('GET /api/student/attendance', () => {
  const findAll = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'student-1', email: 'student@example.com' },
      role: 'student',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createServiceClient).mockReturnValue({} as ReturnType<typeof createServiceClient>);
    jest
      .mocked(AttendanceRepository)
      .mockImplementation(() => ({ findAll }) as unknown as AttendanceRepository);
    findAll.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 50, totalPages: 0 });
  });

  it('normalizes a valid attendance date range', async () => {
    const response = await GET(request('?startDate=2026-12-01&endDate=2026-12-31'), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith({
      student_id: 'student-1',
      from_date: '2026-12-01',
      to_date: '2026-12-31',
    });
  });

  it('rejects an invalid date before creating a service-role client', async () => {
    const response = await GET(request('?startDate=2026-02-30'), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(findAll).not.toHaveBeenCalled();
  });

  it('rejects a reversed date range', async () => {
    const response = await GET(request('?startDate=2026-12-31&endDate=2026-12-01'), {
      params: Promise.resolve({}),
    } as any);

    expect(response.status).toBe(400);
    expect(findAll).not.toHaveBeenCalled();
  });
});
