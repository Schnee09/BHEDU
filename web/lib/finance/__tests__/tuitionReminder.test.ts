import { buildTuitionReminderPayloads } from '@/lib/finance/tuitionReminder';

describe('buildTuitionReminderPayloads', () => {
  it('consolidates multiple unpaid classes for the same child into one parent notification', () => {
    const result = buildTuitionReminderPayloads({
      invoices: [
        {
          id: 'inv-1',
          invoice_number: 'HP-1',
          student_id: 'stu-1',
          student_name: 'Nguyễn Minh Anh',
          class_id: 'cls-1',
          total_amount: 1400000,
          paid_amount: 0,
          due_date: '2026-12-10',
          status: 'pending',
        },
        {
          id: 'inv-2',
          invoice_number: 'HP-2',
          student_id: 'stu-1',
          student_name: 'Nguyễn Minh Anh',
          class_id: 'cls-2',
          total_amount: 1000000,
          paid_amount: 500000,
          due_date: '2026-12-15',
          status: 'partial',
        },
        {
          id: 'inv-3',
          invoice_number: 'HP-3',
          student_id: 'stu-1',
          student_name: 'Nguyễn Minh Anh',
          class_id: 'cls-1',
          total_amount: 1400000,
          paid_amount: 1400000,
          due_date: '2026-11-10',
          status: 'paid',
        },
        {
          id: 'inv-4',
          invoice_number: 'HP-4',
          student_id: 'stu-2',
          student_name: 'Trần Gia Bảo',
          class_id: 'cls-1',
          total_amount: 1000000,
          paid_amount: 0,
          due_date: '2026-12-10',
          status: 'overdue',
        },
      ],
      parentLinks: [
        { parent_id: 'par-1', student_id: 'stu-1', status: 'approved' },
        { parent_id: 'par-2', student_id: 'stu-2', status: 'pending' },
      ],
      classNameById: new Map([
        ['cls-1', '9T1'],
        ['cls-2', '9E2'],
      ]),
    });

    expect(result.unpaidInvoicesCount).toBe(3);
    expect(result.notifiedParentsCount).toBe(1);
    expect(result.studentsWithoutParentCount).toBe(1);
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0]).toMatchObject({
      user_id: 'par-1',
      category: 'finance',
      type: 'warning',
      link: '/dashboard/parent/finance?child_id=stu-1',
      is_read: false,
    });
    expect(result.notifications[0]?.message).toContain('9T1, 9E2');
    expect(result.notifications[0]?.message).toContain('1.900.000 đ');
  });

  it('supports parents_fallback_student, parents_and_students, and excluded students', () => {
    const baseInvoices = [
      {
        id: 'inv-1',
        invoice_number: 'HP-1',
        student_id: 'stu-linked',
        student_name: 'Minh Anh',
        student_code: 'HS01',
        class_id: 'cls-1',
        total_amount: 1000000,
        paid_amount: 0,
        due_date: '2026-12-10',
        status: 'overdue',
      },
      {
        id: 'inv-2',
        invoice_number: 'HP-2',
        student_id: 'stu-unlinked',
        student_name: 'Gia Bảo',
        student_code: 'HS02',
        class_id: 'cls-1',
        total_amount: 800000,
        paid_amount: 0,
        due_date: '2026-12-10',
        status: 'pending',
      },
      {
        id: 'inv-3',
        invoice_number: 'HP-3',
        student_id: 'stu-exempt',
        student_name: 'Hải Nam',
        student_code: 'HS03',
        class_id: 'cls-1',
        total_amount: 700000,
        paid_amount: 0,
        due_date: '2026-12-10',
        status: 'pending',
      },
    ];
    const links = [{ parent_id: 'par-1', student_id: 'stu-linked', status: 'approved' }];
    const classes = new Map([['cls-1', '9T1']]);

    const fallback = buildTuitionReminderPayloads({
      invoices: baseInvoices,
      parentLinks: links,
      classNameById: classes,
      audience: 'parents_fallback_student',
      excludedStudentIds: ['stu-exempt'],
      includeExcludedInSummaries: true,
    });
    expect(fallback.notifications.map((n) => n.user_id).sort()).toEqual(['par-1', 'stu-unlinked']);
    expect(fallback.notifiedParentsCount).toBe(1);
    expect(fallback.notifiedStudentsCount).toBe(1);
    expect(fallback.studentSummaries.find((s) => s.student_id === 'stu-exempt')?.is_excluded).toBe(
      true
    );

    const both = buildTuitionReminderPayloads({
      invoices: baseInvoices,
      parentLinks: links,
      classNameById: classes,
      audience: 'parents_and_students',
      excludedStudentIds: ['stu-exempt'],
    });
    expect(both.notifications.map((n) => n.user_id).sort()).toEqual([
      'par-1',
      'stu-linked',
      'stu-unlinked',
    ]);
    expect(both.notifiedStudentsCount).toBe(2);
  });
});
