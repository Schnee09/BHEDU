import {
  buildAnnouncementNotificationPayloads,
  buildAttendanceAlertPayloads,
  buildGradeUpdatePayloads,
  buildParentLinkNotificationPayload,
  formatVietnameseDate,
  notifyAttendanceAlerts,
  notifyGradeUpdates,
} from '../academicAlerts';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: jest.fn(),
}));

describe('academic alert notification builders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('formats YYYY-MM-DD dates into DD/MM/YYYY', () => {
    expect(formatVietnameseDate('2026-12-29')).toBe('29/12/2026');
    expect(formatVietnameseDate('2026-01-05T08:00:00Z')).toBe('05/01/2026');
    expect(formatVietnameseDate('invalid')).toBe('invalid');
  });

  it('builds absent and late attendance alerts only and deduplicates recipients', () => {
    const result = buildAttendanceAlertPayloads({
      className: 'Toán 9A',
      date: '2026-12-29',
      records: [
        { student_id: 'hs-1', status: 'present' },
        { student_id: 'hs-2', status: 'excused', notes: 'Nghỉ phép' },
        { student_id: 'hs-3', status: 'absent', notes: 'Không phép' },
        { student_id: 'hs-4', status: 'late', remarks: 'Trễ 15 phút' },
      ],
      studentNames: new Map([
        ['hs-3', 'Nguyễn Văn A'],
        ['hs-4', 'Trần Thị B'],
      ]),
      parentLinks: [
        { parent_id: 'ph-1', student_id: 'hs-3', status: 'approved' },
        { parent_id: 'ph-1', student_id: 'hs-3', status: 'approved' },
        { parent_id: 'ph-pending', student_id: 'hs-3', status: 'pending' },
      ],
    });

    expect(result.pushGroups).toHaveLength(2);
    expect(result.rows).toHaveLength(3); // ph-1 + hs-3, plus hs-4

    const absentGroup = result.pushGroups.find((g) => g.userIds.includes('hs-3'));
    expect(absentGroup).toEqual({
      userIds: ['ph-1', 'hs-3'],
      title: 'Thông báo vắng học — Nguyễn Văn A',
      body: 'Học sinh Nguyễn Văn A (Lớp Toán 9A) được ghi nhận vắng mặt ngày 29/12/2026. Ghi chú: Không phép',
      category: 'attendance',
      link: '/dashboard/attendance',
    });

    const lateGroup = result.pushGroups.find((g) => g.userIds.includes('hs-4'));
    expect(lateGroup?.title).toBe('Thông báo đi muộn — Trần Thị B');
    expect(lateGroup?.body).toContain('đi muộn ngày 29/12/2026. Ghi chú: Trễ 15 phút');

    const absentRow = result.rows.find((r) => r.user_id === 'ph-1');
    expect(absentRow?.type).toBe('error');
    const lateRow = result.rows.find((r) => r.user_id === 'hs-4');
    expect(lateRow?.type).toBe('warning');
  });

  it('groups multiple grade components per student into one concise alert', () => {
    const result = buildGradeUpdatePayloads({
      className: 'Lý 10A',
      subjectName: 'Vật lý',
      semester: '1',
      entries: [
        { student_id: 'hs-1', component_type: 'midterm', score: 8.5 },
        { student_id: 'hs-1', component_type: 'final', score: 9 },
        { student_id: 'hs-2', component_type: 'midterm', score: null },
        { student_id: 'hs-3', component_type: 'final', score: Number.NaN },
      ],
      studentNames: new Map([['hs-1', 'Lê Minh C']]),
      parentLinks: [
        { parent_id: 'ph-9', student_id: 'hs-1', status: 'approved' },
        { parent_id: 'ph-rej', student_id: 'hs-1', status: 'rejected' },
      ],
    });

    expect(result.pushGroups).toHaveLength(1);
    expect(result.rows).toHaveLength(2);
    expect(result.pushGroups[0]).toEqual({
      userIds: ['ph-9', 'hs-1'],
      title: 'Cập nhật điểm số — Lê Minh C',
      body: 'Học sinh Lê Minh C (Môn Vật lý, Lớp Lý 10A, HK1) vừa được cập nhật điểm: Giữa kỳ: 8.5, Cuối kỳ: 9.',
      category: 'grade',
      link: '/dashboard/grades',
    });
    expect(result.rows[0]?.type).toBe('info');
    expect(result.rows[0]?.category).toBe('grade');
  });

  it('short-circuits without hitting Supabase when no alertable records exist', async () => {
    const attResult = await notifyAttendanceAlerts({
      classId: 'class-1',
      date: '2026-12-29',
      records: [
        { student_id: 'hs-1', status: 'present' },
        { student_id: 'hs-2', status: 'excused' },
      ],
    });
    const gradeResult = await notifyGradeUpdates({
      classId: 'class-1',
      subjectId: 'sub-1',
      semester: '2',
      entries: [{ student_id: 'hs-1', component_type: 'midterm', score: null }],
    });

    expect(attResult).toEqual({ inserted: 0, pushed: 0 });
    expect(gradeResult).toEqual({ inserted: 0, pushed: 0 });
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('builds parent-link decision notifications for approved and rejected states', () => {
    const approved = buildParentLinkNotificationPayload({
      parentId: 'ph-1',
      studentName: 'Phạm Bảo An',
      status: 'approved',
    });
    expect(approved?.type).toBe('success');
    expect(approved?.link).toBe('/dashboard/parent/finance');
    expect(approved?.message).toContain('Phạm Bảo An');

    const rejected = buildParentLinkNotificationPayload({
      parentId: 'ph-1',
      studentName: 'Phạm Bảo An',
      status: 'rejected',
      notes: 'Sai số điện thoại xác minh',
    });
    expect(rejected?.type).toBe('warning');
    expect(rejected?.message).toContain('Sai số điện thoại xác minh');

    expect(
      buildParentLinkNotificationPayload({
        parentId: 'ph-1',
        status: 'pending',
      })
    ).toBeNull();
  });

  it('builds announcement payloads with urgent prefix and deduplicated recipients', () => {
    const built = buildAnnouncementNotificationPayloads({
      recipientIds: ['u-1', 'u-1', 'u-2'],
      title: 'Nghỉ lễ Tết Dương lịch',
      content: 'Trung tâm nghỉ học từ ngày 01/01.',
      type: 'urgent',
    });

    expect(built.rows).toHaveLength(2);
    expect(built.pushGroup?.userIds).toEqual(['u-1', 'u-2']);
    expect(built.rows[0]?.title).toBe('[Khẩn] Nghỉ lễ Tết Dương lịch');
    expect(built.rows[0]?.type).toBe('warning');
    expect(built.rows[0]?.link).toBe('/dashboard/announcements');
  });
});
