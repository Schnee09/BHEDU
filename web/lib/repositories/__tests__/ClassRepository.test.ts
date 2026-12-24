import { ClassRepository } from '../ClassRepository';

function query(result: { error: { message: string } | null } = { error: null }) {
  const builder: any = result;
  builder.update = jest.fn(() => builder);
  builder.delete = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({ error: result.error }).then(resolve);
  return builder;
}

describe('ClassRepository enrollment cleanup', () => {
  it('ends class enrollments through the lifecycle RPC', async () => {
    const timetableQuery = query();
    const classQuery = query();
    const rpc = jest.fn().mockResolvedValue({ data: 2, error: null });
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'timetable_slots') return timetableQuery;
        return classQuery;
      }),
      rpc,
    } as any;

    await new ClassRepository(supabase).delete('class-1');

    expect(rpc).toHaveBeenCalledWith('end_class_enrollments_atomic', {
      p_class_id: 'class-1',
      p_end_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      p_reason: 'Lớp đã kết thúc',
      p_actor_id: null,
    });
  });

  it('does not delete the class when enrollment cleanup fails', async () => {
    const timetableQuery = query();
    const classQuery = query();
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'timetable_slots') return timetableQuery;
        return classQuery;
      }),
      rpc: jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'database unavailable' },
      }),
    } as any;

    await expect(new ClassRepository(supabase).delete('class-1')).rejects.toThrow(
      'Failed to end class enrollments'
    );
    expect(classQuery.update).not.toHaveBeenCalled();
  });
});

describe('ClassRepository enrollment reads', () => {
  it('counts only active, non-deleted enrollments', async () => {
    const enrollmentQuery: Record<string, any> = { count: 2, error: null };
    for (const method of ['select', 'eq', 'is']) {
      enrollmentQuery[method] = jest.fn().mockReturnValue(enrollmentQuery);
    }
    const supabase = { from: jest.fn().mockReturnValue(enrollmentQuery) } as any;

    const count = await new ClassRepository(supabase).getEnrollmentCount('class-1');

    expect(count).toBe(2);
    expect(enrollmentQuery.eq).toHaveBeenCalledWith('class_id', 'class-1');
    expect(enrollmentQuery.eq).toHaveBeenCalledWith('status', 'enrolled');
    expect(enrollmentQuery.is).toHaveBeenCalledWith('deleted_at', null);
  });

  it('scopes and paginates enrollment counts beyond 1000 rows in findAll', async () => {
    const classRows = [
      { id: 'c1', name: '9T1', teacher_id: null, subject_id: null, academic_year_id: null },
      { id: 'c2', name: '9E2', teacher_id: null, subject_id: null, academic_year_id: null },
    ];
    const classesQuery: Record<string, any> = {};
    for (const method of ['select', 'range']) {
      classesQuery[method] = jest.fn().mockReturnValue(classesQuery);
    }
    classesQuery.order = jest.fn().mockResolvedValue({ data: classRows, count: 2, error: null });

    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      class_id: i % 2 === 0 ? 'c1' : 'c2',
    }));
    const page2 = Array.from({ length: 250 }, () => ({ class_id: 'c1' }));
    const inMock = jest.fn();
    const rangeMock = jest
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });
    const enrollmentQuery: Record<string, any> = {};
    enrollmentQuery.select = jest.fn().mockReturnValue(enrollmentQuery);
    enrollmentQuery.in = inMock.mockReturnValue(enrollmentQuery);
    enrollmentQuery.eq = jest.fn().mockReturnValue(enrollmentQuery);
    enrollmentQuery.is = jest.fn().mockReturnValue(enrollmentQuery);
    enrollmentQuery.order = jest.fn().mockReturnValue(enrollmentQuery);
    enrollmentQuery.range = rangeMock;

    const supabase = {
      from: jest.fn((table: string) => (table === 'enrollments' ? enrollmentQuery : classesQuery)),
    } as any;

    const result = await new ClassRepository(supabase).findAll({ page: 1, pageSize: 20 });

    expect(inMock).toHaveBeenCalledWith('class_id', ['c1', 'c2']);
    expect(rangeMock).toHaveBeenNthCalledWith(1, 0, 999);
    expect(rangeMock).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(result.data.find((c) => c.id === 'c1')?._count?.enrollments).toBe(750);
    expect(result.data.find((c) => c.id === 'c2')?._count?.enrollments).toBe(500);
  });
});
