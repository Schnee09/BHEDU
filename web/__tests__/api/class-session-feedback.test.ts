/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { buildSessionFeedbackNotifications } from '@/lib/notifications/sessionFeedback';

const mockGetAuthContext = jest.fn();
const mockCanAccessClass = jest.fn();
const mockSendPushToUsers = jest.fn();
const mockInsertNotifications = jest.fn();
const mockInsertNotes = jest.fn();

const CLASS_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_1 = '22222222-2222-4222-8222-222222222222';
const STUDENT_2 = '33333333-3333-4333-8333-333333333333';
const OUTSIDER = '44444444-4444-4444-8444-444444444444';
const PARENT_1 = '55555555-5555-4555-8555-555555555555';
const PARENT_2 = '66666666-6666-4666-8666-666666666666';

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: (...args: any[]) => mockGetAuthContext(...args),
}));

jest.mock('@/lib/auth/classAccess', () => ({
  canAccessClass: (...args: any[]) => mockCanAccessClass(...args),
}));

jest.mock('@/lib/notifications/fcm', () => ({
  sendPushToUsers: (...args: any[]) => mockSendPushToUsers(...args),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'classes') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: CLASS_ID, name: 'Toán 12A1' },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'enrollments') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: async () => ({
                  data: [{ student_id: STUDENT_1 }, { student_id: STUDENT_2 }],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'parent_student_links') {
        return {
          select: () => ({
            in: () => ({
              eq: async () => ({
                data: [
                  { parent_id: PARENT_1, student_id: STUDENT_1, status: 'approved' },
                  { parent_id: PARENT_2, student_id: STUDENT_2, status: 'approved' },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'notifications') {
        return { insert: mockInsertNotifications };
      }
      if (table === 'student_notes') {
        return { insert: mockInsertNotes };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  }),
}));

import { POST } from '@/app/api/classes/[classId]/session-feedback/route';

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/classes/${CLASS_ID}/session-feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('sessionFeedback helper', () => {
  it('routes parents to parent attendance link and deduplicates duplicate parents', () => {
    const result = buildSessionFeedbackNotifications({
      className: 'Toán 12A1',
      date: '2026-12-31',
      summary: 'Cả lớp nắm bài tốt.',
      homework: 'Làm bài 1-5 trang 42.',
      targetStudentIds: [STUDENT_1, STUDENT_2],
      parentLinks: [
        { parent_id: PARENT_1, student_id: STUDENT_1, status: 'approved' },
        { parent_id: PARENT_1, student_id: STUDENT_2, status: 'approved' },
        { parent_id: PARENT_2, student_id: STUDENT_2, status: 'pending' },
      ],
    });

    expect(result.parentIds).toEqual([PARENT_1]);
    expect(result.recipientIds).toEqual([PARENT_1, STUDENT_1, STUDENT_2]);
    expect(result.message).toContain('Bài tập / Dặn dò: Làm bài 1-5 trang 42.');
    const parentRow = result.notificationRows.find((r) => r.user_id === PARENT_1);
    const studentRow = result.notificationRows.find((r) => r.user_id === STUDENT_1);
    expect(parentRow?.link).toBe('/dashboard/parent/attendance');
    expect(studentRow?.link).toBe('/dashboard/attendance');
  });
});

describe('POST /api/classes/[classId]/session-feedback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthContext.mockResolvedValue({
      authorized: true,
      role: 'teacher',
      user: { id: 'teacher-1', email: 'gv@bhedu.vn' },
      profile: { id: 'teacher-1', role: 'teacher', full_name: 'GV Toán' },
    });
    mockCanAccessClass.mockResolvedValue(true);
    mockInsertNotifications.mockResolvedValue({ error: null });
    mockInsertNotes.mockResolvedValue({ error: null });
    mockSendPushToUsers.mockResolvedValue(undefined);
  });

  it('broadcasts feedback to all enrolled students and saves notes', async () => {
    const res = await POST(
      makeRequest({
        date: '2026-12-31',
        summary: 'Lớp học tập tích cực.',
        homework: 'Ôn lại chương hàm số.',
        save_to_notes: true,
      }) as any,
      { params: Promise.resolve({ classId: CLASS_ID }) }
    );

    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.targeted_students).toBe(2);
    expect(json.data.parents_notified).toBe(2);
    expect(json.data.notes_saved).toBe(2);
    expect(mockInsertNotifications).toHaveBeenCalledTimes(1);
    expect(mockInsertNotes).toHaveBeenCalledTimes(1);
    expect(mockSendPushToUsers).toHaveBeenCalledWith(
      [PARENT_1, PARENT_2, STUDENT_1, STUDENT_2],
      expect.objectContaining({ category: 'academic' })
    );
  });

  it('returns 403 when teacher cannot access the class', async () => {
    mockCanAccessClass.mockResolvedValue(false);

    const res = await POST(makeRequest({ summary: 'Test feedback' }) as any, {
      params: Promise.resolve({ classId: CLASS_ID }),
    });

    expect(res.status).toBe(403);
    expect(mockInsertNotifications).not.toHaveBeenCalled();
  });

  it('filters student_ids to enrolled students only', async () => {
    const res = await POST(
      makeRequest({
        summary: 'Nhận xét riêng',
        student_ids: [STUDENT_1, OUTSIDER],
        save_to_notes: false,
      }) as any,
      { params: Promise.resolve({ classId: CLASS_ID }) }
    );

    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.targeted_students).toBe(1);
    expect(json.data.notes_saved).toBe(0);
    expect(mockInsertNotes).not.toHaveBeenCalled();
  });
});
