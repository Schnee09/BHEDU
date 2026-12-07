/**
 * @jest-environment node
 */
import { DELETE, GET, PATCH } from '@/app/api/admin/assignments/[id]/route';
import { getAuthContext } from '@/lib/auth/guard';

const assignmentQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  single: jest.fn(),
  maybeSingle: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
};
const gradeQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  is: jest.fn(),
};
const classQuery = {
  select: jest.fn(),
  eq: jest.fn(),
  single: jest.fn(),
};

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: jest.fn().mockResolvedValue({
    authorized: true,
    profile: { id: 'admin-1' },
    role: 'admin',
  }),
}));

jest.mock('@/lib/auth/dataClient', () => ({
  getDataClient: jest.fn().mockResolvedValue({
    supabase: {
      from: jest.fn((table: string) => {
        if (table === 'grades') return gradeQuery;
        if (table === 'classes') return classQuery;
        return assignmentQuery;
      }),
    },
  }),
}));

const context = { params: Promise.resolve({ id: 'assignment-1' }) };

describe('/api/admin/assignments/[id] grade lifecycle', () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    assignmentQuery.select.mockReturnValue(assignmentQuery);
    assignmentQuery.eq.mockReturnValue(assignmentQuery);
    assignmentQuery.delete.mockReturnValue(assignmentQuery);
    assignmentQuery.update.mockReturnValue(assignmentQuery);
    assignmentQuery.maybeSingle.mockResolvedValue({
      data: { id: 'assignment-1' },
      error: null,
    });
    gradeQuery.select.mockReturnValue(gradeQuery);
    gradeQuery.eq.mockReturnValue(gradeQuery);
    gradeQuery.is.mockResolvedValue({ count: 0, error: null });
    classQuery.select.mockReturnValue(classQuery);
    classQuery.eq.mockReturnValue(classQuery);
    classQuery.single.mockResolvedValue({ data: { id: 'class-new' }, error: null });
  });

  afterAll(() => consoleError.mockRestore());

  it('excludes soft-deleted grades from details and statistics', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: {
        id: 'assignment-1',
        max_points: 20,
        grades: [
          { id: 'active', score: 8, graded_at: '2026-11-06T00:00:00.000Z', deleted_at: null },
          {
            id: 'deleted',
            score: 10,
            graded_at: '2026-11-06T00:00:00.000Z',
            deleted_at: '2026-11-06T01:00:00.000Z',
          },
        ],
      },
      error: null,
    });

    const response = await GET(
      new Request('http://localhost/api/admin/assignments/assignment-1'),
      context
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.assignment.grades).toHaveLength(1);
    expect(json.assignment.grades[0].id).toBe('active');
    expect(json.assignment.statistics).toEqual(
      expect.objectContaining({ total_submissions: 1, graded_submissions: 1, average_score: 8 })
    );
  });

  it('checks only active grades before deleting an assignment', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', title: 'Bài kiểm tra' },
      error: null,
    });
    const response = await DELETE(
      new Request('http://localhost/api/admin/assignments/assignment-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(200);
    expect(gradeQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(assignmentQuery.delete).toHaveBeenCalled();
    expect(assignmentQuery.maybeSingle).toHaveBeenCalled();
  });

  it('stops deletion when active grades cannot be verified', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', title: 'Bài kiểm tra' },
      error: null,
    });
    gradeQuery.is.mockResolvedValue({ count: null, error: { message: 'query failed' } });

    const response = await DELETE(
      new Request('http://localhost/api/admin/assignments/assignment-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(500);
    expect(assignmentQuery.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['returns not found when the assignment does not exist', { code: 'PGRST116' }, 404],
    ['reports a failure when the assignment lookup fails', { code: 'PGRST500' }, 500],
  ] as const)('%s', async (_name, error, expectedStatus) => {
    assignmentQuery.single.mockResolvedValue({ data: null, error });

    const response = await DELETE(
      new Request('http://localhost/api/admin/assignments/assignment-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(expectedStatus);
    expect(gradeQuery.select).not.toHaveBeenCalled();
    expect(assignmentQuery.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['reports a deletion failure', null, { message: 'delete failed' }, 500],
    ['returns not found when the assignment disappears before deletion', null, null, 404],
  ] as const)('%s', async (_name, deletedAssignment, error, expectedStatus) => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', title: 'Bài kiểm tra' },
      error: null,
    });
    assignmentQuery.maybeSingle.mockResolvedValue({ data: deletedAssignment, error });

    const response = await DELETE(
      new Request('http://localhost/api/admin/assignments/assignment-1', { method: 'DELETE' }),
      context
    );

    expect(response.status).toBe(expectedStatus);
  });

  it('rejects an invalid assignment point scale', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', class_id: 'class-current' },
      error: null,
    });

    const response = await PATCH(
      new Request('http://localhost/api/admin/assignments/assignment-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ total_points: 0 }),
      }),
      context
    );

    expect(response.status).toBe(400);
    expect(assignmentQuery.update).not.toHaveBeenCalled();
  });

  it('does not move an assignment with active grades to another class', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', class_id: 'class-current', max_points: 20 },
      error: null,
    });
    gradeQuery.is.mockResolvedValue({ count: 2, error: null });

    const response = await PATCH(
      new Request('http://localhost/api/admin/assignments/assignment-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ class_id: 'class-new' }),
      }),
      context
    );

    expect(response.status).toBe(409);
    expect(gradeQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(assignmentQuery.update).not.toHaveBeenCalled();
  });

  it('does not change the point scale after grades have been recorded', async () => {
    assignmentQuery.single.mockResolvedValue({
      data: { id: 'assignment-1', class_id: 'class-current', max_points: 20 },
      error: null,
    });
    gradeQuery.is.mockResolvedValue({ count: 1, error: null });

    const response = await PATCH(
      new Request('http://localhost/api/admin/assignments/assignment-1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ total_points: 25 }),
      }),
      context
    );

    expect(response.status).toBe(409);
    expect(gradeQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(assignmentQuery.update).not.toHaveBeenCalled();
  });

  it.each([
    ['GET', GET, 'grades.view'],
    ['PATCH', PATCH, 'grades.manage'],
    ['DELETE', DELETE, 'grades.manage'],
  ] as const)(
    'returns 403 for %s without the required permission',
    async (method, handler, permission) => {
      jest.mocked(getAuthContext).mockResolvedValue({
        authorized: false,
        profile: { id: 'student-1' },
        role: 'student',
      } as Awaited<ReturnType<typeof getAuthContext>>);

      const response = await handler(
        new Request('http://localhost/api/admin/assignments/assignment-1', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: method === 'PATCH' ? JSON.stringify({ title: 'Kiểm tra' }) : undefined,
        }),
        context
      );

      expect(response.status).toBe(403);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), permission);
      expect(assignmentQuery.select).not.toHaveBeenCalled();
    }
  );

  it('returns 401 when no authenticated profile is available', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: null,
      role: null,
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(
      new Request('http://localhost/api/admin/assignments/assignment-1'),
      context
    );

    expect(response.status).toBe(401);
    expect(assignmentQuery.select).not.toHaveBeenCalled();
  });
});
