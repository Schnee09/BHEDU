import { DashboardRepository } from '../DashboardRepository';

function createQuery(result: { data: unknown; error: unknown; count?: number | null }) {
  const query: Record<string, jest.Mock | ((resolve: (value: unknown) => unknown) => unknown)> = {};
  for (const method of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'or', 'order', 'limit']) {
    query[method] = jest.fn(() => query);
  }
  query.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return query;
}

describe('DashboardRepository.getStudentStats', () => {
  it('does not turn an enrollment query failure into a zero class count', async () => {
    const enrollmentQuery = createQuery({
      data: null,
      error: { message: 'enrollments unavailable' },
    });
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      from: jest.fn(() => enrollmentQuery),
    };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getStudentStats('student-1')).rejects.toThrow(
      'Failed to fetch student enrollments: enrollments unavailable'
    );
  });

  it('does not turn an attendance query failure into a zero attendance rate', async () => {
    const enrollmentQuery = createQuery({ data: [{ class_id: 'class-1' }], error: null });
    const attendanceQuery = createQuery({
      data: null,
      error: { message: 'attendance unavailable' },
    });
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      from: jest.fn((table: string) =>
        table === 'enrollments' ? enrollmentQuery : attendanceQuery
      ),
    };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getStudentStats('student-1')).rejects.toThrow(
      'Failed to fetch student attendance: attendance unavailable'
    );
  });

  it('counts re-enrollment history as one class', async () => {
    const enrollmentQuery = createQuery({
      data: [{ class_id: 'class-1' }, { class_id: 'class-1' }, { class_id: 'class-2' }],
      error: null,
    });
    const attendanceQuery = createQuery({ data: [{ status: 'present' }], error: null });
    const assignmentsQuery = createQuery({ data: [], error: null });
    const gradesQuery = createQuery({ data: [], error: null });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      enrollments: enrollmentQuery,
      attendance: attendanceQuery,
      assignments: assignmentsQuery,
      grades: gradesQuery,
    };
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      from: jest.fn((table: string) => queries[table]),
    };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getStudentStats('student-1');

    expect(result.totalClasses).toBe(2);
    expect(assignmentsQuery.in).toHaveBeenCalledWith('class_id', ['class-1', 'class-2']);
    expect(enrollmentQuery.lte).toHaveBeenCalledWith(
      'enrollment_date',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
    );
    expect(enrollmentQuery.or).toHaveBeenCalledWith(
      expect.stringMatching(/^end_date\.is\.null,end_date\.gte\.\d{4}-\d{2}-\d{2}$/)
    );
  });

  it('reports the full upcoming assignment count while limiting the preview list', async () => {
    const enrollmentQuery = createQuery({ data: [{ class_id: 'class-1' }], error: null });
    const attendanceQuery = createQuery({ data: [], error: null });
    const assignments = Array.from({ length: 5 }, (_, index) => ({
      id: `assignment-${index + 1}`,
      title: `Bài tập ${index + 1}`,
      due_date: `2026-12-${14 + index}`,
      class: { name: 'Toán 9', course: { subject: { name: 'Toán', code: 'MATH' } } },
    }));
    const assignmentsQuery = createQuery({ data: assignments, error: null, count: 8 });
    const gradesQuery = createQuery({ data: [], error: null });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      enrollments: enrollmentQuery,
      attendance: attendanceQuery,
      assignments: assignmentsQuery,
      grades: gradesQuery,
    };
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      from: jest.fn((table: string) => queries[table]),
    };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getStudentStats('student-1');

    expect(result.upcomingAssignments).toBe(8);
    expect(result.upcomingAssignmentsList).toHaveLength(5);
    expect(assignmentsQuery.select).toHaveBeenCalledWith(expect.any(String), { count: 'exact' });
  });
});

describe('DashboardRepository.getBasicStats', () => {
  it('does not turn a failed center count into a zero KPI', async () => {
    const profilesQuery = createQuery({
      data: null,
      error: { message: 'profiles unavailable' },
      count: null,
    });
    const successfulCountQuery = createQuery({ data: null, error: null, count: 3 });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      profiles: profilesQuery,
      classes: successfulCountQuery,
      assignments: successfulCountQuery,
      attendance: successfulCountQuery,
    };
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [], error: null }),
      from: jest.fn((table: string) => queries[table]),
    };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getBasicStats('admin', 'admin-1')).rejects.toThrow(
      'Failed to fetch dashboard student count: profiles unavailable'
    );
  });

  it('does not turn a failed student enrollment lookup into an empty dashboard', async () => {
    const enrollmentQuery = createQuery({
      data: null,
      error: { message: 'enrollments unavailable' },
    });
    const supabase = {
      rpc: jest.fn(),
      from: jest.fn(() => enrollmentQuery),
    };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getBasicStats('student', 'student-1')).rejects.toThrow(
      'Failed to resolve student dashboard classes: enrollments unavailable'
    );
  });
});
