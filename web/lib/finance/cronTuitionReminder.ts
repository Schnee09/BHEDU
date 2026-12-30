import {
  buildTuitionReminderPayloads,
  type NotificationInsertPayload,
  type ReminderInvoiceInput,
  type ReminderParentLinkInput,
} from './tuitionReminder';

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
  daysAhead = 3
): ReminderInvoiceInput[] {
  const cutoff = getCronDueDateCutoff(todayIso, daysAhead);
  return invoices.filter((inv) => {
    if (
      inv.status === 'paid' ||
      inv.status === 'cancelled' ||
      inv.status === 'draft' ||
      inv.status === 'refunded'
    ) {
      return false;
    }
    const remaining = Number(inv.total_amount || 0) - Number(inv.paid_amount || 0);
    if (remaining <= 0) return false;
    if (!inv.due_date) return false;
    return inv.due_date.slice(0, 10) <= cutoff;
  });
}

export function buildDeduplicatedCronReminders({
  invoices,
  parentLinks,
  classNameById,
  todayIso,
  recentNotifications,
  daysAhead = 3,
}: {
  invoices: ReminderInvoiceInput[];
  parentLinks: ReminderParentLinkInput[];
  classNameById: Map<string, string>;
  todayIso: string;
  recentNotifications: RecentNotificationKeyInput[];
  daysAhead?: number;
}): {
  notifications: NotificationInsertPayload[];
  skippedDuplicateCount: number;
  eligibleInvoicesCount: number;
} {
  const eligible = filterCronReminderInvoices(invoices, todayIso, daysAhead);
  const built = buildTuitionReminderPayloads({
    invoices: eligible,
    parentLinks,
    classNameById,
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
