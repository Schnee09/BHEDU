/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/parent/child/[id]/attendance-today/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => {
  const actual = jest.requireActual('@/lib/logger');
  return {
    ...actual,
    logger: { ...actual.logger, error: jest.fn() },
  };
});

const linkQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  maybeSingle: jest.fn(),
};
linkQuery.select.mockReturnValue(linkQuery);
linkQuery.eq.mockReturnValue(linkQuery);

const attendanceQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  is: jest.fn(),
};
attendanceQuery.select.mockReturnValue(attendanceQuery);
attendanceQuery.eq.mockReturnValue(attendanceQuery);

const STUDENT_ID = '223e4567-e89b-42d3-a456-426614174000';
const context = { params: Promise.resolve({ id: STUDENT_ID }) };

describe('GET /api/parent/child/[id]/attendance-today', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1', email: 'parent@example.com' },
      role: 'parent',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) =>
        table === 'parent_student_links' ? linkQuery : attendanceQuery
      ),
    } as unknown as ReturnType<typeof createServiceClient>);
    linkQuery.maybeSingle.mockResolvedValue({ data: { id: 'link-1' }, error: null });
    attendanceQuery.is.mockResolvedValue({ data: [], error: null });
  });

  it('returns every class attendance record for a student with multiple classes', async () => {
    attendanceQuery.is.mockResolvedValue({
      data: [
        {
          id: 'attendance-1',
          class_id: 'class-1',
          status: 'present',
          class: { id: 'class-1', name: 'Toán 9' },
        },
        {
          id: 'attendance-2',
          class_id: 'class-2',
          status: 'late',
          class: { id: 'class-2', name: 'Ngữ văn 9' },
        },
      ],
      error: null,
    });

    const response = await GET(
      new NextRequest('http://localhost/api/parent/child/student-1/attendance-today'),
      context
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({ marked: true, status: 'multiple' });
    expect(body.data.records).toEqual([
      { id: 'attendance-1', classId: 'class-1', className: 'Toán 9', status: 'present' },
      { id: 'attendance-2', classId: 'class-2', className: 'Ngữ văn 9', status: 'late' },
    ]);
  });

  it('returns an empty record list when attendance has not been marked', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/parent/child/student-1/attendance-today'),
      context
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toEqual({ marked: false, status: 'unknown', records: [] });
  });

  it('rejects an invalid student ID before creating a service-role client', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/parent/child/not-a-uuid/attendance-today'),
      { params: Promise.resolve({ id: 'not-a-uuid' }) }
    );

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('reports a link lookup failure as a server error', async () => {
    linkQuery.maybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'database unavailable' },
    });

    const response = await GET(
      new NextRequest('http://localhost/api/parent/child/student/attendance-today'),
      context
    );

    expect(response.status).toBe(500);
    expect(attendanceQuery.select).not.toHaveBeenCalled();
  });

  it('returns forbidden when the parent link does not exist', async () => {
    linkQuery.maybeSingle.mockResolvedValue({ data: null, error: null });

    const response = await GET(
      new NextRequest('http://localhost/api/parent/child/student/attendance-today'),
      context
    );

    expect(response.status).toBe(403);
    expect(attendanceQuery.select).not.toHaveBeenCalled();
  });
});
