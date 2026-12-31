/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import {
  formatTutoringSessionNote,
  getVietnamWeekStartDate,
  parseTutoringSessionNote,
} from '@/lib/tutoring/sessionNote';

const mockSaveWeeklyNote = jest.fn();
const mockDeleteWeeklyNote = jest.fn();
const mockSendPushToUsers = jest.fn();
const mockGetAuthContext = jest.fn();
const mockInsertNotifications = jest.fn();

let mockSlotData: any = null;
let mockProfileData: any = null;
let mockParentLinks: any[] = [];

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: (...args: any[]) => mockGetAuthContext(...args),
}));

jest.mock('@/lib/notifications/fcm', () => ({
  sendPushToUsers: (...args: any[]) => mockSendPushToUsers(...args),
}));

jest.mock('@/lib/repositories/TimetableRepository', () => ({
  TimetableRepository: jest.fn().mockImplementation(() => ({
    saveWeeklyNote: mockSaveWeeklyNote,
    deleteWeeklyNote: mockDeleteWeeklyNote,
  })),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'timetable_slots') {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                maybeSingle: async () => ({ data: mockSlotData, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockProfileData, error: null }),
            }),
          }),
        };
      }
      if (table === 'parent_student_links') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: mockParentLinks, error: null }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return {
          insert: mockInsertNotifications,
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { PATCH } from '@/app/api/tutor/sessions/[slotId]/route';

function makeAuth(role: string, userId = 'user-1', profileId = 'profile-1') {
  return {
    authorized: true,
    role,
    user: { id: userId, email: `${role}@bhedu.vn` },
    profile: { id: profileId, user_id: userId, role, full_name: role },
  };
}

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/tutor/sessions/slot-1', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('tutoring sessionNote helper', () => {
  it('round-trips all 4 statuses cleanly', () => {
    for (const status of ['scheduled', 'completed', 'cancelled', 'makeup'] as const) {
      const formatted = formatTutoringSessionNote(status, 'Học sinh tiếp thu tốt');
      const parsed = parseTutoringSessionNote(formatted);
      expect(parsed).toEqual({
        status,
        feedback: 'Học sinh tiếp thu tốt',
      });
    }
  });

  it('handles empty feedback and scheduled status', () => {
    expect(formatTutoringSessionNote('scheduled', '   ')).toBe('');
    expect(formatTutoringSessionNote('completed', '')).toBe('[Hoàn thành]');
    expect(parseTutoringSessionNote('[hoàn thành]')).toEqual({
      status: 'completed',
      feedback: '',
    });
    expect(parseTutoringSessionNote(null)).toEqual({
      status: 'scheduled',
      feedback: '',
    });
  });

  it('computes Vietnam Monday week start date', () => {
    // 2026-12-30 is Wednesday
    const monday = getVietnamWeekStartDate(new Date('2026-12-30T10:00:00+07:00'));
    expect(monday).toBe('2026-12-28');
  });
});

describe('PATCH /api/tutor/sessions/[slotId]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSlotData = {
      id: 'slot-1',
      student_id: 'student-1',
      teacher_id: 'tutor-profile-1',
      day_of_week: 2,
      start_time: '18:00:00',
      end_time: '19:30:00',
      subject: { name: 'Toán' },
      student: { id: 'student-1', full_name: 'Nguyễn Văn A' },
    };
    mockProfileData = { id: 'tutor-profile-1' };
    mockParentLinks = [{ parent_id: 'parent-1' }];
    mockSaveWeeklyNote.mockResolvedValue({});
    mockDeleteWeeklyNote.mockResolvedValue(undefined);
    mockInsertNotifications.mockResolvedValue({ error: null });
    mockSendPushToUsers.mockResolvedValue(undefined);
  });

  it('allows tutor to check in own slot and notifies parents + student', async () => {
    mockGetAuthContext.mockResolvedValue(makeAuth('tutor', 'tutor-user-1', 'tutor-profile-1'));

    const res = await PATCH(
      makeRequest({
        status: 'completed',
        feedback: 'Hoàn thành bài tập đại số',
        week_start_date: '2026-12-28',
        notify_parent: true,
      }) as any,
      { params: Promise.resolve({ slotId: 'slot-1' }) }
    );

    const json = await res.json();
    expect(res.status).toBe(200);
    expect(mockSaveWeeklyNote).toHaveBeenCalledWith(
      'slot-1',
      '2026-12-28',
      '[Hoàn thành] Hoàn thành bài tập đại số'
    );
    expect(mockInsertNotifications).toHaveBeenCalledTimes(1);
    const insertedRows = mockInsertNotifications.mock.calls[0][0];
    expect(insertedRows.map((r: any) => r.user_id)).toEqual(['parent-1', 'student-1']);
    expect(mockSendPushToUsers).toHaveBeenCalledWith(
      ['parent-1', 'student-1'],
      expect.objectContaining({ category: 'academic', link: '/dashboard/timetable' })
    );
    expect(json.data.session_status).toBe('completed');
    expect(json.data.notified_count).toBe(2);
  });

  it('rejects tutor trying to update another tutor slot', async () => {
    mockGetAuthContext.mockResolvedValue(makeAuth('tutor', 'other-tutor', 'other-profile'));
    mockProfileData = { id: 'other-profile' };

    const res = await PATCH(makeRequest({ status: 'completed', feedback: 'Test' }) as any, {
      params: Promise.resolve({ slotId: 'slot-1' }),
    });

    expect(res.status).toBe(403);
    expect(mockSaveWeeklyNote).not.toHaveBeenCalled();
  });

  it('allows staff to update any tutoring slot', async () => {
    mockGetAuthContext.mockResolvedValue(makeAuth('staff', 'staff-user-1', 'staff-profile-1'));

    const res = await PATCH(
      makeRequest({ status: 'cancelled', feedback: 'Học sinh bận thi' }) as any,
      { params: Promise.resolve({ slotId: 'slot-1' }) }
    );

    expect(res.status).toBe(200);
    expect(mockSaveWeeklyNote).toHaveBeenCalledWith(
      'slot-1',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      '[Hủy ca] Học sinh bận thi'
    );
  });
});
