import { DashboardRepository } from '../DashboardRepository';

function createQuery(result: { data: unknown; error: unknown; count?: number | null }) {
  const query: Record<string, jest.Mock | ((resolve: (value: unknown) => unknown) => unknown)> = {};
  for (const method of [
    'select',
    'eq',
    'in',
    'is',
    'gte',
    'lte',
    'or',
    'order',
    'limit',
    'range',
  ]) {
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
    expect(profilesQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(successfulCountQuery.is).toHaveBeenCalledWith('deleted_at', null);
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
    expect(enrollmentQuery.lte).toHaveBeenCalledWith(
      'enrollment_date',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
    );
    expect(enrollmentQuery.or).toHaveBeenCalledWith(
      expect.stringMatching(/^end_date\.is\.null,end_date\.gte\.\d{4}-\d{2}-\d{2}$/)
    );
  });
});

describe('DashboardRepository.getTeacherStats', () => {
  it('counts only effective enrollments and unique students', async () => {
    const classesQuery = createQuery({
      data: [{ id: 'class-1' }, { id: 'class-2' }],
      error: null,
    });
    const enrollmentsQuery = createQuery({
      data: [{ student_id: 'student-1' }, { student_id: 'student-1' }, { student_id: 'student-2' }],
      error: null,
    });
    const attendanceQuery = createQuery({ data: null, error: null, count: 2 });
    const timetableQuery = createQuery({ data: null, error: null, count: 3 });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      classes: classesQuery,
      enrollments: enrollmentsQuery,
      attendance: attendanceQuery,
      timetable_slots: timetableQuery,
    };
    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [{ average_gpa: '8.25' }], error: null }),
      from: jest.fn((table: string) => queries[table]),
    };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getTeacherStats('teacher-1');

    expect(result).toMatchObject({
      myClassCount: 2,
      myStudentCount: 2,
      myClassesAvgGPA: 8.25,
      todayAttendanceMarked: true,
      todaySlotsCount: 3,
    });
    expect(enrollmentsQuery.lte).toHaveBeenCalledWith(
      'enrollment_date',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
    );
    expect(enrollmentsQuery.or).toHaveBeenCalledWith(
      expect.stringMatching(/^end_date\.is\.null,end_date\.gte\.\d{4}-\d{2}-\d{2}$/)
    );
  });

  it('does not turn a failed class lookup into an empty teacher dashboard', async () => {
    const classesQuery = createQuery({
      data: null,
      error: { message: 'classes unavailable' },
    });
    const supabase = {
      rpc: jest.fn(),
      from: jest.fn(() => classesQuery),
    };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getTeacherStats('teacher-1')).rejects.toThrow(
      'Failed to fetch teacher classes: classes unavailable'
    );
  });
});

describe('DashboardRepository.getOwnerStats', () => {
  it('counts unique effective enrollments for class utilization', async () => {
    const profilesQuery = createQuery({
      data: [{ created_at: '2026-01-10', is_active: true }],
      error: null,
      count: 4,
    });
    const classesQuery = createQuery({
      data: [
        {
          id: 'class-1',
          name: 'Toán 9',
          max_capacity: 10,
          teacher: { full_name: 'Giáo viên A' },
          subject: { name: 'Toán' },
          enrollments: [
            {
              id: 'enrollment-1',
              student_id: 'student-1',
              status: 'enrolled',
              enrollment_date: '2020-01-01',
              end_date: null,
              deleted_at: null,
            },
            {
              id: 'enrollment-2',
              student_id: 'student-1',
              status: 'active',
              enrollment_date: '2020-01-01',
              end_date: null,
              deleted_at: null,
            },
            {
              id: 'enrollment-3',
              student_id: 'student-2',
              status: 'enrolled',
              enrollment_date: '2020-01-01',
              end_date: '2020-12-31',
              deleted_at: null,
            },
          ],
        },
      ],
      error: null,
    });
    const announcementsQuery = createQuery({
      data: [{ is_published: true }, { is_published: false }],
      error: null,
    });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      profiles: profilesQuery,
      classes: classesQuery,
      announcements: announcementsQuery,
    };
    const supabase = { from: jest.fn((table: string) => queries[table]) };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getOwnerStats();

    expect(result.classUtilization[0]).toMatchObject({
      studentCount: 1,
      maxCapacity: 10,
      utilizationRate: 10,
      subjectName: 'Toán',
    });
    expect(classesQuery.is).toHaveBeenCalledWith('deleted_at', null);
    expect(profilesQuery.is).toHaveBeenCalledWith('deleted_at', null);
  });

  it('paginates owner student metrics beyond 1,000 rows', async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      created_at: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`,
      is_active: true,
    }));
    const page2 = Array.from({ length: 25 }, () => ({
      created_at: '2026-02-01',
      is_active: true,
    }));
    const profilesQuery = createQuery({ data: [], error: null, count: 4 });
    (profilesQuery.range as jest.Mock)
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });

    const classesQuery = createQuery({ data: [], error: null });
    const announcementsQuery = createQuery({ data: [], error: null });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      profiles: profilesQuery,
      classes: classesQuery,
      announcements: announcementsQuery,
    };
    const supabase = { from: jest.fn((table: string) => queries[table]) };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getOwnerStats();

    expect(profilesQuery.order).toHaveBeenCalledWith('id', { ascending: true });
    expect(profilesQuery.range).toHaveBeenCalledTimes(2);
    expect(profilesQuery.range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(profilesQuery.range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(result.studentsCount).toBe(1025);
  });

  it('does not turn a failed owner query into empty metrics', async () => {
    const profilesQuery = createQuery({
      data: null,
      error: { message: 'profiles unavailable' },
    });
    const supabase = { from: jest.fn(() => profilesQuery) };
    const repository = new DashboardRepository(supabase as never);

    await expect(repository.getOwnerStats()).rejects.toThrow(
      'Failed to fetch owner student metrics: profiles unavailable'
    );
  });
});

describe('DashboardRepository.getStudentStats', () => {
  it('queries assignments with direct class subject join without nonexistent courses table', async () => {
    const enrollmentsQuery = createQuery({
      data: [{ class_id: 'class-1' }],
      error: null,
    });
    const attendanceQuery = createQuery({
      data: [{ status: 'present' }],
      error: null,
    });
    const assignmentsQuery = createQuery({
      data: [
        {
          id: 'assign-1',
          title: 'Bài tập 1',
          due_date: '2026-12-20',
          class: { name: 'Toán 9', subject: { name: 'Toán', code: 'MATH' } },
        },
      ],
      error: null,
      count: 1,
    });
    const gradesQuery = createQuery({
      data: [{ score: 8.5, created_at: '2026-12-10' }],
      error: null,
    });
    const queries: Record<string, ReturnType<typeof createQuery>> = {
      enrollments: enrollmentsQuery,
      attendance: attendanceQuery,
      assignments: assignmentsQuery,
      grades: gradesQuery,
    };
    const supabase = {
      rpc: jest.fn().mockResolvedValue({
        data: [{ student_id: 'student-1', average: '8.5', rank: '1' }],
        error: null,
      }),
      from: jest.fn((table: string) => queries[table]),
    };
    const repository = new DashboardRepository(supabase as never);

    const result = await repository.getStudentStats('student-1');

    expect(result.upcomingAssignmentsList[0]).toMatchObject({
      id: 'assign-1',
      className: 'Toán 9',
      subjectName: 'Toán',
      subjectCode: 'MATH',
    });
    expect(assignmentsQuery.select).toHaveBeenCalledWith(
      expect.stringContaining('subject:subjects(name, code)'),
      { count: 'exact' }
    );
    expect(assignmentsQuery.select).not.toHaveBeenCalledWith(
      expect.stringContaining('courses'),
      expect.anything()
    );
  });
});
