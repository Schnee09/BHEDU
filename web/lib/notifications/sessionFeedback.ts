import { formatVietnameseDate, type NotificationInsertRow } from './academicAlerts';

export interface SessionFeedbackParentLink {
  parent_id: string;
  student_id: string;
  status: string;
}

export interface SessionFeedbackMessage {
  title: string;
  message: string;
  noteContent: string;
}

export function buildSessionFeedbackMessage({
  className,
  date,
  summary,
  homework,
}: {
  className: string;
  date: string;
  summary: string;
  homework?: string | null;
}): SessionFeedbackMessage {
  const dateLabel = formatVietnameseDate(date);
  const trimmedSummary = summary.trim();
  const trimmedHomework = (homework ?? '').trim();
  const title = `Nhận xét buổi học — Lớp ${className} (${dateLabel})`;
  const message = trimmedHomework
    ? `${trimmedSummary}\nBài tập / Dặn dò: ${trimmedHomework}`
    : trimmedSummary;
  const noteContent = `[Nhận xét buổi ${dateLabel} - Lớp ${className}] ${message}`;

  return { title, message, noteContent };
}

export function buildSessionFeedbackNotifications({
  className,
  date,
  summary,
  homework,
  targetStudentIds,
  parentLinks,
}: {
  className: string;
  date: string;
  summary: string;
  homework?: string | null;
  targetStudentIds: string[];
  parentLinks: SessionFeedbackParentLink[];
}): {
  title: string;
  message: string;
  noteContent: string;
  parentIds: string[];
  recipientIds: string[];
  notificationRows: NotificationInsertRow[];
  pushPayload: { title: string; body: string; category: string; link: string };
} {
  const { title, message, noteContent } = buildSessionFeedbackMessage({
    className,
    date,
    summary,
    homework,
  });

  const uniqueStudents = Array.from(new Set(targetStudentIds.filter(Boolean)));
  const studentSet = new Set(uniqueStudents);

  const parentSet = new Set<string>();
  for (const link of parentLinks) {
    if (link.status !== 'approved') continue;
    if (!link.parent_id || !studentSet.has(link.student_id)) continue;
    parentSet.add(link.parent_id);
  }

  const parentIds = Array.from(parentSet);
  const recipientIds = Array.from(new Set([...parentIds, ...uniqueStudents]));

  const notificationRows: NotificationInsertRow[] = [];
  for (const userId of recipientIds) {
    const isParent = parentSet.has(userId);
    notificationRows.push({
      user_id: userId,
      title,
      message,
      type: 'info',
      category: 'academic',
      link: isParent ? '/dashboard/parent/attendance' : '/dashboard/attendance',
      is_read: false,
    });
  }

  return {
    title,
    message,
    noteContent,
    parentIds,
    recipientIds,
    notificationRows,
    pushPayload: {
      title,
      body: message,
      category: 'academic',
      link: '/dashboard/attendance',
    },
  };
}
