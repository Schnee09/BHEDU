/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/teacher/classes/route';
import { getAuthContext } from '@/lib/auth/guard';
import { classService } from '@/lib/services';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(async () => true),
}));
jest.mock('@/lib/services', () => ({
  classService: {
    getClasses: jest.fn(),
    getEnrollmentCountsByClassIds: jest.fn(),
  },
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

describe('GET /api/teacher/classes enrichment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1', role: 'teacher', email: 'dungc@teacher.bhedu.vn' },
      role: 'teacher',
    } as any);
  });

  it('enriches active teacher classes with enrollment counts and class subject names', async () => {
    jest.mocked(classService.getClasses).mockResolvedValue({
      classes: [
        {
          id: 'cls-1',
          name: '6T4 — T3-5 18h30-20h — Cô Dung',
          subject_id: 'subj-math',
          deleted_at: null,
          teacher: { id: 'teacher-1', first_name: 'Cô', last_name: 'Dung' },
          academic_years: { id: 'yr-1', name: '2026-2027' },
        },
        {
          id: 'cls-deleted',
          name: 'Deleted Class',
          subject_id: 'subj-math',
          deleted_at: '2026-12-01T00:00:00.000Z',
        },
      ],
      total: 2,
      page: 1,
      pageSize: 100,
    } as any);

    jest
      .mocked(classService.getEnrollmentCountsByClassIds)
      .mockResolvedValue(new Map([['cls-1', 10]]));

    const inMock = jest.fn().mockResolvedValue({
      data: [{ id: 'subj-math', name: 'Toán', code: 'TOAN' }],
      error: null,
    });
    const selectMock = jest.fn(() => ({ in: inMock }));
    const fromMock = jest.fn(() => ({ select: selectMock }));
    jest.mocked(createServiceClient).mockReturnValue({ from: fromMock } as any);

    const request = new NextRequest('http://localhost/api/teacher/classes');
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(classService.getClasses).toHaveBeenCalledWith({
      teacherId: 'teacher-1',
      status: 'active',
      pageSize: 100,
    });
    expect(classService.getEnrollmentCountsByClassIds).toHaveBeenCalledWith(['cls-1']);
    expect(fromMock).toHaveBeenCalledWith('subjects');
    expect(inMock).toHaveBeenCalledWith('id', ['subj-math']);
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].enrollment_count).toBe(10);
    expect(body.data[0]._count).toEqual({ enrollments: 10 });
    expect(body.data[0].subject).toEqual({ id: 'subj-math', name: 'Toán', code: 'TOAN' });
  });

  it('returns empty array without querying enrollments when teacher has no active classes', async () => {
    jest.mocked(classService.getClasses).mockResolvedValue({
      classes: [],
      total: 0,
      page: 1,
      pageSize: 100,
    } as any);

    const request = new NextRequest('http://localhost/api/teacher/classes');
    const response = await GET(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ success: true, data: [] });
    expect(classService.getEnrollmentCountsByClassIds).not.toHaveBeenCalled();
  });
});
