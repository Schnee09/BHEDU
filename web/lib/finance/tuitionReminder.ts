import type { ReminderAudience } from './reminderSettings';

export interface ReminderInvoiceInput {
  id: string;
  invoice_number: string;
  student_id: string;
  student_name?: string | null;
  student_code?: string | null;
  class_id?: string | null;
  total_amount: number | string | null;
  paid_amount: number | string | null;
  due_date: string;
  status: string;
}

export interface ReminderParentLinkInput {
  parent_id: string;
  student_id: string;
  status: string;
}

export interface NotificationInsertPayload {
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'error';
  category: string;
  link: string;
  is_read: boolean;
}

export interface ReminderStudentSummary {
  student_id: string;
  student_name: string;
  student_code: string | null;
  invoice_count: number;
  total_remaining: number;
  earliest_due_date: string;
  class_names: string[];
  approved_parent_count: number;
  is_excluded: boolean;
  is_overdue: boolean;
}

export interface BuildTuitionRemindersResult {
  notifications: NotificationInsertPayload[];
  unpaidInvoicesCount: number;
  notifiedParentsCount: number;
  notifiedStudentsCount: number;
  studentsWithoutParentCount: number;
  studentSummaries: ReminderStudentSummary[];
}

export function buildTuitionReminderPayloads({
  invoices,
  parentLinks,
  classNameById,
  audience = 'parents_only',
  excludedStudentIds = [],
  includeExcludedInSummaries = false,
  todayIso,
}: {
  invoices: ReminderInvoiceInput[];
  parentLinks: ReminderParentLinkInput[];
  classNameById: Map<string, string>;
  audience?: ReminderAudience;
  excludedStudentIds?: string[];
  includeExcludedInSummaries?: boolean;
  todayIso?: string;
}): BuildTuitionRemindersResult {
  const excludedSet = new Set(excludedStudentIds);

  const unpaidInvoices = invoices.filter((inv) => {
    if (
      inv.status === 'paid' ||
      inv.status === 'cancelled' ||
      inv.status === 'draft' ||
      inv.status === 'refunded'
    ) {
      return false;
    }
    const remaining = Number(inv.total_amount || 0) - Number(inv.paid_amount || 0);
    return remaining > 0;
  });

  const parentsByStudent = new Map<string, Set<string>>();
  for (const link of parentLinks) {
    if (link.status !== 'approved') continue;
    const set = parentsByStudent.get(link.student_id) || new Set<string>();
    set.add(link.parent_id);
    parentsByStudent.set(link.student_id, set);
  }

  // Group unpaid invoices per student so summaries and notifications remain concise
  const studentMap = new Map<
    string,
    {
      studentId: string;
      studentName: string;
      studentCode: string | null;
      totalRemaining: number;
      invoiceCount: number;
      classNames: Set<string>;
      earliestDueDate: string;
      hasOverdue: boolean;
      parentIds: Set<string>;
      isExcluded: boolean;
    }
  >();

  for (const inv of unpaidInvoices) {
    const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
    const className = inv.class_id ? classNameById.get(inv.class_id) : undefined;
    const isExcluded = excludedSet.has(inv.student_id);
    const invDueDate = inv.due_date ? inv.due_date.slice(0, 10) : '';
    const isInvOverdue =
      inv.status === 'overdue' || Boolean(todayIso && invDueDate && invDueDate < todayIso);

    let entry = studentMap.get(inv.student_id);
    if (!entry) {
      entry = {
        studentId: inv.student_id,
        studentName: inv.student_name || 'con',
        studentCode: inv.student_code || null,
        totalRemaining: 0,
        invoiceCount: 0,
        classNames: new Set<string>(),
        earliestDueDate: inv.due_date,
        hasOverdue: false,
        parentIds: parentsByStudent.get(inv.student_id) || new Set<string>(),
        isExcluded,
      };
      studentMap.set(inv.student_id, entry);
    }

    entry.totalRemaining += remaining;
    entry.invoiceCount += 1;
    if (className) entry.classNames.add(className);
    if (inv.due_date && (!entry.earliestDueDate || inv.due_date < entry.earliestDueDate)) {
      entry.earliestDueDate = inv.due_date;
    }
    if (isInvOverdue) entry.hasOverdue = true;
    if (!entry.studentCode && inv.student_code) entry.studentCode = inv.student_code;
  }

  const notifications: NotificationInsertPayload[] = [];
  const notifiedParents = new Set<string>();
  const notifiedStudents = new Set<string>();
  const studentsWithoutParent = new Set<string>();
  const studentSummaries: ReminderStudentSummary[] = [];

  for (const entry of studentMap.values()) {
    const classList = Array.from(entry.classNames);
    const classSuffix = classList.length > 0 ? ` (${classList.join(', ')})` : '';
    const dueLabel = entry.earliestDueDate
      ? ` Hạn đóng: ${new Date(entry.earliestDueDate).toLocaleDateString('vi-VN')}.`
      : '';
    const hasApprovedParents = entry.parentIds.size > 0;

    if (!entry.isExcluded || includeExcludedInSummaries) {
      studentSummaries.push({
        student_id: entry.studentId,
        student_name: entry.studentName,
        student_code: entry.studentCode,
        invoice_count: entry.invoiceCount,
        total_remaining: entry.totalRemaining,
        earliest_due_date: entry.earliestDueDate,
        class_names: classList,
        approved_parent_count: entry.parentIds.size,
        is_excluded: entry.isExcluded,
        is_overdue: entry.hasOverdue,
      });
    }

    if (entry.isExcluded) {
      continue;
    }

    if (!hasApprovedParents) {
      studentsWithoutParent.add(entry.studentId);
    }

    if (hasApprovedParents) {
      for (const parentId of entry.parentIds) {
        notifiedParents.add(parentId);
        notifications.push({
          user_id: parentId,
          title: `Thông báo học phí — ${entry.studentName}`,
          message: `Học sinh ${entry.studentName}${classSuffix} hiện có ${entry.invoiceCount} hóa đơn chưa đóng với tổng số tiền ${entry.totalRemaining.toLocaleString('vi-VN')} đ.${dueLabel} Bấm để xem chi tiết và quét mã VietQR.`,
          type: 'warning',
          category: 'finance',
          link: `/dashboard/parent/finance?child_id=${encodeURIComponent(entry.studentId)}`,
          is_read: false,
        });
      }
    }

    const shouldNotifyStudent =
      audience === 'parents_and_students' ||
      (audience === 'parents_fallback_student' && !hasApprovedParents);

    if (shouldNotifyStudent) {
      notifiedStudents.add(entry.studentId);
      notifications.push({
        user_id: entry.studentId,
        title: `Nhắc học phí — ${entry.studentName}`,
        message: `Bạn${classSuffix} hiện có ${entry.invoiceCount} hóa đơn học phí chưa đóng với tổng số tiền ${entry.totalRemaining.toLocaleString('vi-VN')} đ.${dueLabel} Vui lòng nhắc phụ huynh hoặc liên hệ lễ tân để hoàn tất.`,
        type: 'warning',
        category: 'finance',
        link: '/dashboard',
        is_read: false,
      });
    }
  }

  studentSummaries.sort((a, b) => b.total_remaining - a.total_remaining);

  return {
    notifications,
    unpaidInvoicesCount: unpaidInvoices.length,
    notifiedParentsCount: notifiedParents.size,
    notifiedStudentsCount: notifiedStudents.size,
    studentsWithoutParentCount: studentsWithoutParent.size,
    studentSummaries,
  };
}
