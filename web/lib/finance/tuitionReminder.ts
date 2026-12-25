export interface ReminderInvoiceInput {
  id: string;
  invoice_number: string;
  student_id: string;
  student_name?: string | null;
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

export interface BuildTuitionRemindersResult {
  notifications: NotificationInsertPayload[];
  unpaidInvoicesCount: number;
  notifiedParentsCount: number;
  studentsWithoutParentCount: number;
}

export function buildTuitionReminderPayloads({
  invoices,
  parentLinks,
  classNameById,
}: {
  invoices: ReminderInvoiceInput[];
  parentLinks: ReminderParentLinkInput[];
  classNameById: Map<string, string>;
}): BuildTuitionRemindersResult {
  const unpaidInvoices = invoices.filter((inv) => {
    if (inv.status === 'paid' || inv.status === 'cancelled') return false;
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

  // Group unpaid invoices per (parent_id, student_id) so each parent gets 1 concise notification per child
  const grouped = new Map<
    string,
    {
      parentId: string;
      studentId: string;
      studentName: string;
      totalRemaining: number;
      invoiceCount: number;
      classNames: Set<string>;
      earliestDueDate: string;
    }
  >();

  const studentsWithoutParent = new Set<string>();

  for (const inv of unpaidInvoices) {
    const parentIds = parentsByStudent.get(inv.student_id);
    if (!parentIds || parentIds.size === 0) {
      studentsWithoutParent.add(inv.student_id);
      continue;
    }

    const remaining = Math.max(0, Number(inv.total_amount || 0) - Number(inv.paid_amount || 0));
    const className = inv.class_id ? classNameById.get(inv.class_id) : undefined;

    for (const parentId of parentIds) {
      const key = `${parentId}:${inv.student_id}`;
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          parentId,
          studentId: inv.student_id,
          studentName: inv.student_name || 'con',
          totalRemaining: 0,
          invoiceCount: 0,
          classNames: new Set<string>(),
          earliestDueDate: inv.due_date,
        };
        grouped.set(key, entry);
      }
      entry.totalRemaining += remaining;
      entry.invoiceCount += 1;
      if (className) entry.classNames.add(className);
      if (inv.due_date && (!entry.earliestDueDate || inv.due_date < entry.earliestDueDate)) {
        entry.earliestDueDate = inv.due_date;
      }
    }
  }

  const notifications: NotificationInsertPayload[] = [];
  const notifiedParents = new Set<string>();

  for (const entry of grouped.values()) {
    notifiedParents.add(entry.parentId);
    const classList = Array.from(entry.classNames);
    const classSuffix = classList.length > 0 ? ` (${classList.join(', ')})` : '';
    const dueLabel = entry.earliestDueDate
      ? ` Hạn đóng: ${new Date(entry.earliestDueDate).toLocaleDateString('vi-VN')}.`
      : '';

    notifications.push({
      user_id: entry.parentId,
      title: `Thông báo học phí — ${entry.studentName}`,
      message: `Học sinh ${entry.studentName}${classSuffix} hiện có ${entry.invoiceCount} hóa đơn chưa đóng với tổng số tiền ${entry.totalRemaining.toLocaleString('vi-VN')} đ.${dueLabel} Bấm để xem chi tiết và quét mã VietQR.`,
      type: 'warning',
      category: 'finance',
      link: `/dashboard/parent/finance?child_id=${encodeURIComponent(entry.studentId)}`,
      is_read: false,
    });
  }

  return {
    notifications,
    unpaidInvoicesCount: unpaidInvoices.length,
    notifiedParentsCount: notifiedParents.size,
    studentsWithoutParentCount: studentsWithoutParent.size,
  };
}
