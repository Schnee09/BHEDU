import { createServiceClient } from '@/lib/supabase/server';
import { sendPushToUsers } from './fcm';

export interface NotificationInsertRow {
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  category: string;
  link: string;
  is_read: boolean;
}

export interface AcademicPushGroup {
  userIds: string[];
  title: string;
  body: string;
  category: string;
  link: string;
}

export interface AttendanceAlertRecordInput {
  student_id: string;
  status: string;
  notes?: string | null;
  remarks?: string | null;
}

export interface GradeAlertEntryInput {
  student_id: string;
  component_type?: string | null;
  score?: number | null;
}

export interface ParentLinkRow {
  parent_id: string;
  student_id: string;
  status: string;
}

export interface AcademicAlertDispatchResult {
  inserted: number;
  pushed: number;
}

const COMPONENT_LABELS: Record<string, string> = {
  oral: 'Miệng',
  fifteen_min: '15 phút',
  one_period: '1 tiết',
  midterm: 'Giữa kỳ',
  final: 'Cuối kỳ',
};

const CHUNK_SIZE = 200;

export function formatVietnameseDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function buildApprovedParentsByStudent(parentLinks: ParentLinkRow[]): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const link of parentLinks) {
    if (link.status !== 'approved' || !link.parent_id || !link.student_id) continue;
    const set = map.get(link.student_id) ?? new Set<string>();
    set.add(link.parent_id);
    map.set(link.student_id, set);
  }
  const result = new Map<string, string[]>();
  for (const [studentId, parents] of map.entries()) {
    result.set(studentId, Array.from(parents));
  }
  return result;
}

function formatSemesterLabel(semester?: string | null): string | null {
  if (!semester) return null;
  const normalized = semester.trim().toLowerCase();
  if (normalized === '1' || normalized === 'hk1' || normalized === 'sem1') return 'HK1';
  if (normalized === '2' || normalized === 'hk2' || normalized === 'sem2') return 'HK2';
  return semester.trim();
}

export function buildAttendanceAlertPayloads({
  className,
  date,
  records,
  studentNames,
  parentLinks,
}: {
  className?: string | null;
  date: string;
  records: AttendanceAlertRecordInput[];
  studentNames: Map<string, string>;
  parentLinks: ParentLinkRow[];
}): { rows: NotificationInsertRow[]; pushGroups: AcademicPushGroup[] } {
  // Deduplicate per student_id, keeping the latest record
  const latestByStudent = new Map<string, AttendanceAlertRecordInput>();
  for (const record of records) {
    if (record.status !== 'absent' && record.status !== 'late') continue;
    if (!record.student_id) continue;
    latestByStudent.set(record.student_id, record);
  }

  if (latestByStudent.size === 0) {
    return { rows: [], pushGroups: [] };
  }

  const parentsByStudent = buildApprovedParentsByStudent(parentLinks);
  const dateLabel = formatVietnameseDate(date);
  const classSuffix = className ? ` (Lớp ${className})` : '';
  const rows: NotificationInsertRow[] = [];
  const pushGroups: AcademicPushGroup[] = [];

  for (const [studentId, record] of latestByStudent.entries()) {
    const studentName = studentNames.get(studentId) || 'Học sinh';
    const isAbsent = record.status === 'absent';
    const title = isAbsent
      ? `Thông báo vắng học — ${studentName}`
      : `Thông báo đi muộn — ${studentName}`;
    const rawNote = (record.notes ?? record.remarks ?? '').trim();
    const noteSuffix = rawNote ? ` Ghi chú: ${rawNote}` : '';
    const message = isAbsent
      ? `Học sinh ${studentName}${classSuffix} được ghi nhận vắng mặt ngày ${dateLabel}.${noteSuffix}`
      : `Học sinh ${studentName}${classSuffix} được ghi nhận đi muộn ngày ${dateLabel}.${noteSuffix}`;
    const type: NotificationInsertRow['type'] = isAbsent ? 'error' : 'warning';
    const recipients = Array.from(new Set([...(parentsByStudent.get(studentId) ?? []), studentId]));

    for (const userId of recipients) {
      rows.push({
        user_id: userId,
        title,
        message,
        type,
        category: 'attendance',
        link: '/dashboard/attendance',
        is_read: false,
      });
    }

    pushGroups.push({
      userIds: recipients,
      title,
      body: message,
      category: 'attendance',
      link: '/dashboard/attendance',
    });
  }

  return { rows, pushGroups };
}

export function buildGradeUpdatePayloads({
  className,
  subjectName,
  semester,
  entries,
  studentNames,
  parentLinks,
}: {
  className?: string | null;
  subjectName?: string | null;
  semester?: string | null;
  entries: GradeAlertEntryInput[];
  studentNames: Map<string, string>;
  parentLinks: ParentLinkRow[];
}): { rows: NotificationInsertRow[]; pushGroups: AcademicPushGroup[] } {
  // Group valid numeric scores per student_id to avoid spam
  const entriesByStudent = new Map<string, Array<{ label: string; score: number }>>();

  for (const entry of entries) {
    if (!entry.student_id) continue;
    if (typeof entry.score !== 'number' || !Number.isFinite(entry.score)) continue;
    const rawType = (entry.component_type ?? '').trim().toLowerCase();
    const label = COMPONENT_LABELS[rawType] ?? 'Điểm';
    const list = entriesByStudent.get(entry.student_id) ?? [];
    const existingIdx = list.findIndex((item) => item.label === label);
    if (existingIdx >= 0) {
      list[existingIdx] = { label, score: entry.score };
    } else {
      list.push({ label, score: entry.score });
    }
    entriesByStudent.set(entry.student_id, list);
  }

  if (entriesByStudent.size === 0) {
    return { rows: [], pushGroups: [] };
  }

  const parentsByStudent = buildApprovedParentsByStudent(parentLinks);
  const semesterLabel = formatSemesterLabel(semester);
  const contextParts = [
    subjectName ? `Môn ${subjectName}` : null,
    className ? `Lớp ${className}` : null,
    semesterLabel,
  ].filter((part): part is string => Boolean(part));
  const contextSuffix = contextParts.length > 0 ? ` (${contextParts.join(', ')})` : '';

  const rows: NotificationInsertRow[] = [];
  const pushGroups: AcademicPushGroup[] = [];

  for (const [studentId, scoreItems] of entriesByStudent.entries()) {
    const studentName = studentNames.get(studentId) || 'Học sinh';
    const title = `Cập nhật điểm số — ${studentName}`;
    const scoreSummary = scoreItems.map((item) => `${item.label}: ${item.score}`).join(', ');
    const message = `Học sinh ${studentName}${contextSuffix} vừa được cập nhật điểm: ${scoreSummary}.`;
    const recipients = Array.from(new Set([...(parentsByStudent.get(studentId) ?? []), studentId]));

    for (const userId of recipients) {
      rows.push({
        user_id: userId,
        title,
        message,
        type: 'info',
        category: 'grade',
        link: '/dashboard/grades',
        is_read: false,
      });
    }

    pushGroups.push({
      userIds: recipients,
      title,
      body: message,
      category: 'grade',
      link: '/dashboard/grades',
    });
  }

  return { rows, pushGroups };
}

async function insertAndDispatch(
  rows: NotificationInsertRow[],
  pushGroups: AcademicPushGroup[]
): Promise<AcademicAlertDispatchResult> {
  if (rows.length === 0) {
    return { inserted: 0, pushed: 0 };
  }

  const supabase = createServiceClient();
  let inserted = 0;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase.from('notifications').insert(chunk);
    if (error) {
      console.warn('Failed to insert academic alert notifications:', error.message);
    } else {
      inserted += chunk.length;
    }
  }

  let pushed = 0;
  const results = await Promise.allSettled(
    pushGroups.map((group) =>
      sendPushToUsers(group.userIds, {
        title: group.title,
        body: group.body,
        category: group.category,
        link: group.link,
      })
    )
  );
  for (const res of results) {
    if (res.status === 'fulfilled') {
      pushed += res.value.sent;
    }
  }

  return { inserted, pushed };
}

export async function notifyAttendanceAlerts({
  classId,
  date,
  records,
}: {
  classId: string;
  date: string;
  records: AttendanceAlertRecordInput[];
}): Promise<AcademicAlertDispatchResult> {
  const alertRecords = records.filter(
    (record) => record.student_id && (record.status === 'absent' || record.status === 'late')
  );
  if (alertRecords.length === 0) {
    return { inserted: 0, pushed: 0 };
  }

  try {
    const supabase = createServiceClient();
    const studentIds = Array.from(new Set(alertRecords.map((r) => r.student_id)));

    const [classRes, profilesRes, parentLinksRes] = await Promise.all([
      supabase.from('classes').select('name').eq('id', classId).maybeSingle(),
      supabase.from('profiles').select('id, full_name').in('id', studentIds),
      supabase
        .from('parent_student_links')
        .select('parent_id, student_id, status')
        .in('student_id', studentIds)
        .eq('status', 'approved'),
    ]);

    const studentNames = new Map<string, string>();
    for (const row of profilesRes.data ?? []) {
      if (row.id && row.full_name) {
        studentNames.set(row.id, row.full_name);
      }
    }

    const built = buildAttendanceAlertPayloads({
      className: classRes.data?.name ?? null,
      date,
      records: alertRecords,
      studentNames,
      parentLinks: (parentLinksRes.data ?? []) as ParentLinkRow[],
    });

    return await insertAndDispatch(built.rows, built.pushGroups);
  } catch (err) {
    console.warn('Attendance alert notification skipped:', err);
    return { inserted: 0, pushed: 0 };
  }
}

export async function notifyGradeUpdates({
  classId,
  subjectId,
  subjectCode,
  semester,
  entries,
}: {
  classId: string;
  subjectId?: string | null;
  subjectCode?: string | null;
  semester?: string | null;
  entries: GradeAlertEntryInput[];
}): Promise<AcademicAlertDispatchResult> {
  const validEntries = entries.filter(
    (entry) => entry.student_id && typeof entry.score === 'number' && Number.isFinite(entry.score)
  );
  if (validEntries.length === 0) {
    return { inserted: 0, pushed: 0 };
  }

  try {
    const supabase = createServiceClient();
    const studentIds = Array.from(new Set(validEntries.map((e) => e.student_id)));

    const subjectPromise = subjectId
      ? supabase.from('subjects').select('name').eq('id', subjectId).maybeSingle()
      : subjectCode
        ? supabase.from('subjects').select('name').eq('code', subjectCode).maybeSingle()
        : Promise.resolve({ data: null });

    const [classRes, subjectRes, profilesRes, parentLinksRes] = await Promise.all([
      supabase.from('classes').select('name').eq('id', classId).maybeSingle(),
      subjectPromise,
      supabase.from('profiles').select('id, full_name').in('id', studentIds),
      supabase
        .from('parent_student_links')
        .select('parent_id, student_id, status')
        .in('student_id', studentIds)
        .eq('status', 'approved'),
    ]);

    const studentNames = new Map<string, string>();
    for (const row of profilesRes.data ?? []) {
      if (row.id && row.full_name) {
        studentNames.set(row.id, row.full_name);
      }
    }

    const built = buildGradeUpdatePayloads({
      className: classRes.data?.name ?? null,
      subjectName: subjectRes.data?.name ?? subjectCode ?? null,
      semester,
      entries: validEntries,
      studentNames,
      parentLinks: (parentLinksRes.data ?? []) as ParentLinkRow[],
    });

    return await insertAndDispatch(built.rows, built.pushGroups);
  } catch (err) {
    console.warn('Grade update notification skipped:', err);
    return { inserted: 0, pushed: 0 };
  }
}

export function buildParentLinkNotificationPayload({
  parentId,
  studentName,
  status,
  notes,
}: {
  parentId: string;
  studentName?: string | null;
  status: string;
  notes?: string | null;
}): NotificationInsertRow | null {
  if (!parentId) return null;
  const label = studentName?.trim() || 'học sinh';
  const noteSuffix = notes?.trim() ? ` Ghi chú: ${notes.trim()}` : '';

  if (status === 'approved') {
    return {
      user_id: parentId,
      title: 'Đã duyệt kết nối phụ huynh',
      message: `Yêu cầu kết nối với học sinh ${label} đã được trung tâm phê duyệt. Bạn có thể theo dõi điểm danh, điểm số và học phí ngay trong ứng dụng.`,
      type: 'success',
      category: 'system',
      link: '/dashboard/parent/finance',
      is_read: false,
    };
  }

  if (status === 'rejected') {
    return {
      user_id: parentId,
      title: 'Yêu cầu kết nối phụ huynh bị từ chối',
      message: `Yêu cầu kết nối với học sinh ${label} chưa được phê duyệt.${noteSuffix}`,
      type: 'warning',
      category: 'system',
      link: '/dashboard',
      is_read: false,
    };
  }

  return null;
}

export async function notifyParentLinkDecision({
  parentId,
  studentName,
  status,
  notes,
}: {
  parentId: string;
  studentName?: string | null;
  status: string;
  notes?: string | null;
}): Promise<AcademicAlertDispatchResult> {
  const row = buildParentLinkNotificationPayload({ parentId, studentName, status, notes });
  if (!row) {
    return { inserted: 0, pushed: 0 };
  }

  try {
    return await insertAndDispatch(
      [row],
      [
        {
          userIds: [row.user_id],
          title: row.title,
          body: row.message,
          category: row.category,
          link: row.link,
        },
      ]
    );
  } catch (err) {
    console.warn('Parent link notification skipped:', err);
    return { inserted: 0, pushed: 0 };
  }
}

export function buildAnnouncementNotificationPayloads({
  recipientIds,
  title,
  content,
  type,
}: {
  recipientIds: string[];
  title: string;
  content?: string | null;
  type?: string | null;
}): { rows: NotificationInsertRow[]; pushGroup: AcademicPushGroup | null } {
  const uniqueRecipients = Array.from(
    new Set(recipientIds.filter((id) => Boolean(id && id.trim())))
  );
  if (uniqueRecipients.length === 0) {
    return { rows: [], pushGroup: null };
  }

  const isUrgent = type === 'urgent';
  const rawTitle = title.trim();
  const finalTitle = isUrgent && !rawTitle.startsWith('[Khẩn]') ? `[Khẩn] ${rawTitle}` : rawTitle;
  const rawBody = (content ?? '').trim() || rawTitle;
  const finalBody = rawBody.length > 240 ? `${rawBody.slice(0, 237)}...` : rawBody;
  const notifType: NotificationInsertRow['type'] = isUrgent ? 'warning' : 'info';

  const rows: NotificationInsertRow[] = uniqueRecipients.map((userId) => ({
    user_id: userId,
    title: finalTitle,
    message: finalBody,
    type: notifType,
    category: 'system',
    link: '/dashboard/announcements',
    is_read: false,
  }));

  return {
    rows,
    pushGroup: {
      userIds: uniqueRecipients,
      title: finalTitle,
      body: finalBody,
      category: 'system',
      link: '/dashboard/announcements',
    },
  };
}

export async function notifyAnnouncementPublished({
  title,
  content,
  type,
  excludeUserId,
}: {
  title: string;
  content?: string | null;
  type?: string | null;
  excludeUserId?: string | null;
}): Promise<AcademicAlertDispatchResult> {
  try {
    const supabase = createServiceClient();
    const recipientIds: string[] = [];
    const pageSize = 500;
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('is_active', true)
        .range(from, from + pageSize - 1);

      if (error || !data || data.length === 0) break;
      for (const row of data) {
        if (row.id && row.id !== excludeUserId) {
          recipientIds.push(row.id);
        }
      }
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const built = buildAnnouncementNotificationPayloads({
      recipientIds,
      title,
      content,
      type,
    });

    if (!built.pushGroup) {
      return { inserted: 0, pushed: 0 };
    }

    return await insertAndDispatch(built.rows, [built.pushGroup]);
  } catch (err) {
    console.warn('Announcement push notification skipped:', err);
    return { inserted: 0, pushed: 0 };
  }
}
