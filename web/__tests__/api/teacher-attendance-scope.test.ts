/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/teacher/attendance/route';
import { getAuthContext } from '@/lib/auth/guard';
import { AttendanceRepository } from '@/lib/repositories/AttendanceRepository';
import { classService } from '@/lib/services';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn(() => ({})) }));
jest.mock('@/lib/repositories/AttendanceRepository', () => ({ AttendanceRepository: jest.fn() }));
jest.mock('@/lib/services', () => ({
  classService: { getClasses: jest.fn() },
}));

describe('teacher attendance query scope', () => {
  const findAll = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1', role: 'teacher' },
      role: 'teacher',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(classService.getClasses).mockResolvedValue({
      classes: [{ id: 'class-1' }, { id: 'class-2' }],
      total: 2,
      page: 1,
      pageSize: 20,
    } as never);
    jest.mocked(AttendanceRepository).mockImplementation(() => ({ findAll }) as never);
    findAll.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 50 });
  });

  it('passes all assigned class ids into the repository when no class is selected', async () => {
    const response = await GET(new NextRequest('http://localhost/api/teacher/attendance'), {
      params: Promise.resolve({}),
    });

    expect(response.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({ class_id: undefined, class_ids: ['class-1', 'class-2'] })
    );
  });

  it('uses only the selected assigned class in the repository query', async () => {
    await GET(new NextRequest('http://localhost/api/teacher/attendance?classId=class-2'), {
      params: Promise.resolve({}),
    });

    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({ class_id: 'class-2', class_ids: undefined })
    );
  });
});
