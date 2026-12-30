import {
  buildDeduplicatedCronReminders,
  filterCronReminderInvoices,
  getCronDueDateCutoff,
} from '../cronTuitionReminder';

describe('cron tuition reminder helper', () => {
  it('computes due date cutoff 3 days ahead in UTC', () => {
    expect(getCronDueDateCutoff('2026-12-29', 3)).toBe('2027-01-01');
  });

  it('selects only unpaid invoices due within 3 days or already overdue', () => {
    const invoices = [
      {
        id: '1',
        invoice_number: 'HD01',
        student_id: 'hs-1',
        total_amount: 500000,
        paid_amount: 0,
        due_date: '2026-12-25', // overdue
        status: 'overdue',
      },
      {
        id: '2',
        invoice_number: 'HD02',
        student_id: 'hs-2',
        total_amount: 500000,
        paid_amount: 200000,
        due_date: '2027-01-01', // exactly +3 days
        status: 'partial',
      },
      {
        id: '3',
        invoice_number: 'HD03',
        student_id: 'hs-3',
        total_amount: 500000,
        paid_amount: 0,
        due_date: '2027-01-10', // too far away
        status: 'pending',
      },
      {
        id: '4',
        invoice_number: 'HD04',
        student_id: 'hs-4',
        total_amount: 500000,
        paid_amount: 500000, // already paid
        due_date: '2026-12-20',
        status: 'pending',
      },
    ];

    const filtered = filterCronReminderInvoices(invoices, '2026-12-29', 3);
    expect(filtered.map((i) => i.id)).toEqual(['1', '2']);
  });

  it('skips reminders already sent to the same parent within the last 7 days', () => {
    const result = buildDeduplicatedCronReminders({
      todayIso: '2026-12-29',
      invoices: [
        {
          id: '1',
          invoice_number: 'HD01',
          student_id: 'hs-1',
          student_name: 'An',
          total_amount: 500000,
          paid_amount: 0,
          due_date: '2026-12-28',
          status: 'overdue',
        },
        {
          id: '2',
          invoice_number: 'HD02',
          student_id: 'hs-2',
          student_name: 'Bình',
          total_amount: 600000,
          paid_amount: 0,
          due_date: '2026-12-30',
          status: 'pending',
        },
      ],
      parentLinks: [
        { parent_id: 'ph-1', student_id: 'hs-1', status: 'approved' },
        { parent_id: 'ph-2', student_id: 'hs-2', status: 'approved' },
      ],
      classNameById: new Map(),
      recentNotifications: [{ user_id: 'ph-1', title: 'Thông báo học phí — An' }],
    });

    expect(result.eligibleInvoicesCount).toBe(2);
    expect(result.skippedDuplicateCount).toBe(1);
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0]?.user_id).toBe('ph-2');
  });

  it('supports overdue_only scope and excludedStudentIds', () => {
    const invoices = [
      {
        id: 'overdue-1',
        invoice_number: 'HD01',
        student_id: 'hs-1',
        total_amount: 500000,
        paid_amount: 0,
        due_date: '2026-12-28',
        status: 'pending',
      },
      {
        id: 'overdue-exempt',
        invoice_number: 'HD02',
        student_id: 'hs-exempt',
        total_amount: 500000,
        paid_amount: 0,
        due_date: '2026-12-20',
        status: 'overdue',
      },
      {
        id: 'due-soon',
        invoice_number: 'HD03',
        student_id: 'hs-2',
        total_amount: 500000,
        paid_amount: 0,
        due_date: '2026-12-30',
        status: 'pending',
      },
    ];

    const filtered = filterCronReminderInvoices(invoices, '2026-12-29', 3, {
      invoiceScope: 'overdue_only',
      excludedStudentIds: ['hs-exempt'],
    });
    expect(filtered.map((i) => i.id)).toEqual(['overdue-1']);
  });
});
