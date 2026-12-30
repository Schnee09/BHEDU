/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as getAttendance } from '@/app/api/attendance/route';
import { GET as getTodayOverview } from '@/app/api/attendance/today-overview/route';
import { GET as getAttendanceReport } from '@/app/api/reports/attendance/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(async () => true),
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

const STAFF_AUTH = {
  profile: {
    id: 'staff-1',
    user_id: 'staff-1',
    email: 'staff@bhedu.vn',
    role: 'staff',
    full_name: 'Lễ tân',
  },
  role: 'staff',
  authorized: true,
};

const TUTOR_AUTH = {
  profile: {
    id: 'tutor-1',
    user_id: 'tutor-1',
    email: 'tutor@bhedu.vn',
    role: 'tutor',
    full_name: 'Gia sư',
  },
  role: 'tutor',
  authorized: true,
};

describe('Attendance role-scoped views & staff access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows staff to view center-wide attendance records without teacher_id filter', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue(STAFF_AUTH);
    const rangeMock = jest.fn().mockResolvedValue({
      data: [
        { id: 'att-1', student_id: 's1', class_id: 'c1', date: '2026-12-30', status: 'present' },
        { id: 'att-2', student_id: 's2', class_id: 'c2', date: '2026-12-30', status: 'late' },
      ],
      count: 2,
      error: null,
    });
    const summaryQuery: any = {};
    for (const m of ['select', 'eq', 'in', 'gte', 'lte']) {
      summaryQuery[m] = jest.fn().mockReturnValue(summaryQuery);
    }
    summaryQuery.is = jest.fn().mockResolvedValue({
      data: [{ status: 'present' }, { status: 'late' }],
      error: null,
    });

    const listQuery: any = {};
    for (const m of ['select', 'eq', 'is', 'in', 'gte', 'lte']) {
      listQuery[m] = jest.fn().mockReturnValue(listQuery);
    }
    listQuery.range = jest.fn().mockReturnValue({
      order: rangeMock,
    });

    let call = 0;
    const fromMock = jest.fn((table: string) => {
      if (table === 'classes') {
        throw new Error('staff should NOT query classes.teacher_id');
      }
      call += 1;
      return call === 1 ? listQuery : summaryQuery;
    });
    (createServiceClient as jest.Mock).mockReturnValue({ from: fromMock });

    const res = await getAttendance(new NextRequest('http://localhost/api/attendance?limit=20'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data).toHaveLength(2);
    expect(json.summary.conductScore).toBe(8.8);
    expect(json.summary.conductLabel).toBe('Tốt');
  });

  it('returns empty attendance safely for tutor role', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue(TUTOR_AUTH);
    (createServiceClient as jest.Mock).mockReturnValue({ from: jest.fn() });

    const res = await getAttendance(new NextRequest('http://localhost/api/attendance'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data).toEqual([]);
    expect(json.summary.conductScore).toBeNull();
  });

  it('allows staff to access center-wide attendance report with conduct score & at-risk list', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue(STAFF_AUTH);
    const query: any = {};
    for (const m of ['select', 'eq', 'is', 'gte', 'lte', 'order', 'limit']) {
      query[m] = jest.fn().mockReturnValue(query);
    }
    query.then = undefined;
    // ReportsRepository calls .limit(...) or awaits range — mock both
    const resultRows = [
      {
        id: '1',
        date: '2026-12-28',
        status: 'absent',
        remarks: '',
        student_id: 'stu-risk',
        student: { full_name: 'Nguyễn Văn A' },
        class_id: 'cls-1',
        class: { name: '9T1' },
      },
      {
        id: '2',
        date: '2026-12-29',
        status: 'absent',
        remarks: '',
        student_id: 'stu-risk',
        student: { full_name: 'Nguyễn Văn A' },
        class_id: 'cls-1',
        class: { name: '9T1' },
      },
      {
        id: '3',
        date: '2026-12-29',
        status: 'present',
        remarks: '',
        student_id: 'stu-ok',
        student: { full_name: 'Trần Thị B' },
        class_id: 'cls-1',
        class: { name: '9T1' },
      },
    ];
    query.range = jest.fn().mockResolvedValue({ data: resultRows, error: null });
    query.limit = jest.fn().mockResolvedValue({ data: resultRows, error: null });

    (createServiceClient as jest.Mock).mockReturnValue({ from: jest.fn(() => query) });

    const res = await getAttendanceReport(
      new NextRequest('http://localhost/api/reports/attendance')
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.aggregates.total).toBe(3);
    expect(json.aggregates.conduct_score).toBe(3.3);
    expect(json.aggregates.at_risk_students).toHaveLength(1);
    expect(json.aggregates.at_risk_students[0].student_id).toBe('stu-risk');
  });

  it('returns today overview with unmarked classes and parent phone for absent students', async () => {
    (getAuthContext as jest.Mock).mockResolvedValue(STAFF_AUTH);
    const todayDayOfWeek = new Date().getUTCDay();

    (createServiceClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'classes') {
          return {
            select: jest.fn().mockReturnValue({
              is: jest.fn().mockReturnValue({
                order: jest.fn().mockResolvedValue({
                  data: [
                    { id: 'c1', name: '9T1', teacher_id: 't1', status: 'active' },
                    { id: 'c2', name: '8A1', teacher_id: 't2', status: 'active' },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'timetable_slots') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  is: jest.fn().mockResolvedValue({
                    data: [
                      { class_id: 'c1', day_of_week: todayDayOfWeek, start_time: '17:30:00' },
                      { class_id: 'c2', day_of_week: todayDayOfWeek, start_time: '19:00:00' },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'enrollments') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                lte: jest.fn().mockReturnValue({
                  or: jest.fn().mockReturnValue({
                    is: jest.fn().mockResolvedValue({
                      data: [{ class_id: 'c1' }, { class_id: 'c1' }, { class_id: 'c2' }],
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'attendance') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                eq: jest.fn().mockReturnValue({
                  is: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: 'att-1',
                        class_id: 'c1',
                        student_id: 'stu-1',
                        status: 'absent',
                        remarks: 'Chưa báo trước',
                        student: { id: 'stu-1', full_name: 'Lê Minh', student_code: 'HS09' },
                        class: { id: 'c1', name: '9T1' },
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'parent_student_links') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({
                  data: [
                    {
                      student_id: 'stu-1',
                      parent: { full_name: 'Mẹ Minh', phone: '0901234567' },
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      }),
    });

    const res = await getTodayOverview(
      new NextRequest('http://localhost/api/attendance/today-overview')
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.is_management).toBe(true);
    expect(json.data.scheduled_today_count).toBe(2);
    expect(json.data.marked_today_count).toBe(1);
    expect(json.data.unmarked_today_count).toBe(1);
    expect(json.data.absent_today[0].parent_phone).toBe('0901234567');
  });
});
