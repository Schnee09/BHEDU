import {
  buildTuitionReminderPayloads,
  type NotificationInsertPayload,
  type ReminderInvoiceInput,
  type ReminderParentLinkInput,
} from './tuitionReminder';
import type { ReminderAudience, ReminderInvoiceScope } from './reminderSettings';

export interface RecentNotificationKeyInput {
  user_id: string;
  title: string;
}

export function getCronDueDateCutoff(todayIso: string, daysAhead = 3): string {
  const base = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + daysAhead);
  return base.toISOString().slice(0, 10);
}

export function filterCronReminderInvoices(
  invoices: ReminderInvoiceInput[],
  todayIso: string,
  daysAhead = 3,
  options?: {
    invoiceScope?: ReminderInvoiceScope;
    excludedStudentIds?: string[];
  }
): ReminderInvoiceInput[] {
  const today = todayIso.slice(0, 10);
  const cutoff = getCronDueDateCutoff(today, daysAhead);
  const invoiceScope = options?.invoiceScope || 'due_soon_and_overdue';
  const excludedSet = new Set(options?.excludedStudentIds || []);

  return invoices.filter((inv) => {
    if (
      inv.status === 'paid' ||
      inv.status === 'cancelled' ||
      inv.status === 'draft' ||
      inv.status === 'refunded'
    ) {
      return false;
    }
    if (excludedSet.has(inv.student_id)) return false;
    const remaining = Number(inv.total_amount || 0) - Number(inv.paid_amount || 0);
    if (remaining <= 0) return false;
    if (!inv.due_date) return false;
    const dueDate = inv.due_date.slice(0, 10);
    if (invoiceScope === 'overdue_only') {
      return dueDate < today;
    }
    return dueDate <= cutoff;
  });
}

export function buildDeduplicatedCronReminders({
  invoices,
  parentLinks,
  classNameById,
  todayIso,
  recentNotifications,
  daysAhead = 3,
  audience = 'parents_only',
  invoiceScope = 'due_soon_and_overdue',
  excludedStudentIds = [],
}: {
  invoices: ReminderInvoiceInput[];
  parentLinks: ReminderParentLinkInput[];
  classNameById: Map<string, string>;
  todayIso: string;
  recentNotifications: RecentNotificationKeyInput[];
  daysAhead?: number;
  audience?: ReminderAudience;
  invoiceScope?: ReminderInvoiceScope;
  excludedStudentIds?: string[];
}): {
  notifications: NotificationInsertPayload[];
  skippedDuplicateCount: number;
  eligibleInvoicesCount: number;
} {
  const eligible = filterCronReminderInvoices(invoices, todayIso, daysAhead, {
    invoiceScope,
    excludedStudentIds,
  });
  const built = buildTuitionReminderPayloads({
    invoices: eligible,
    parentLinks,
    classNameById,
    audience,
    excludedStudentIds,
    todayIso,
  });

  const recentKeys = new Set(recentNotifications.map((n) => `${n.user_id}::${n.title}`));
  const notifications: NotificationInsertPayload[] = [];
  let skippedDuplicateCount = 0;

  for (const row of built.notifications) {
    const key = `${row.user_id}::${row.title}`;
    if (recentKeys.has(key)) {
      skippedDuplicateCount += 1;
      continue;
    }
    notifications.push(row);
  }

  return {
    notifications,
    skippedDuplicateCount,
    eligibleInvoicesCount: eligible.length,
  };
}
