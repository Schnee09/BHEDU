import crypto from 'node:crypto';

export const BACKUP_TABLES = [
  'profiles',
  'student_profiles',
  'teacher_profiles',
  'guardians',
  'classes',
  'enrollments',
  'enrollment_events',
  'parent_student_links',
  'timetable_slots',
  'weekly_notes',
  'subjects',
  'academic_years',
  'semesters',
  'payment_methods',
  'class_tuition_rates',
  'student_tuition_discounts',
  'student_accounts',
  'invoices',
  'invoice_items',
  'payments',
  'payment_allocations',
  'payment_refund_allocations',
  'payment_refunds',
  'bank_statement_batches',
  'bank_statement_transactions',
  'grades',
  'attendance',
  'assignments',
  'announcements',
  'notifications',
  'user_device_tokens',
  'student_requests',
  'import_logs',
  'import_errors',
  'school_settings',
] as const;

export type BackupTableName = (typeof BACKUP_TABLES)[number];

export interface BackupSnapshotPayload {
  createdAt: string;
  projectRef: string;
  tables: Record<string, Array<Record<string, unknown>>>;
  skippedTables: Record<string, string>;
  errors: Record<string, string>;
}

export interface BackupSnapshotSummary {
  createdAt: string;
  projectRef: string;
  tableCounts: Record<string, number>;
  roleCounts: Record<string, number>;
  activeClassesCount: number;
  activeEnrollmentsCount: number;
  nonCancelledInvoicesCount: number;
  openInvoicesCount: number;
  totalBilled: number;
  totalPaid: number;
  totalOpenDebt: number;
  skippedTables: string[];
  errorTables: string[];
}

export function computeSnapshotSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function formatBackupFolderName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hh = pad(date.getUTCHours());
  const mm = pad(date.getUTCMinutes());
  const ss = pad(date.getUTCSeconds());
  return `snapshot_${y}${m}${d}_${hh}${mm}${ss}`;
}

export function summarizeBackupSnapshot(snapshot: BackupSnapshotPayload): BackupSnapshotSummary {
  const tableCounts: Record<string, number> = {};
  for (const [table, rows] of Object.entries(snapshot.tables)) {
    tableCounts[table] = rows.length;
  }

  const profiles = snapshot.tables.profiles ?? [];
  const roleCounts: Record<string, number> = {};
  for (const p of profiles) {
    if (p.deleted_at) continue;
    const role = typeof p.role === 'string' && p.role ? p.role : 'unknown';
    roleCounts[role] = (roleCounts[role] ?? 0) + 1;
  }

  const classes = snapshot.tables.classes ?? [];
  const activeClassesCount = classes.filter((c) => !c.deleted_at).length;

  const enrollments = snapshot.tables.enrollments ?? [];
  const activeEnrollmentsCount = enrollments.filter((e) => !e.deleted_at).length;

  const invoices = snapshot.tables.invoices ?? [];
  let nonCancelledInvoicesCount = 0;
  let openInvoicesCount = 0;
  let totalBilled = 0;
  let totalPaid = 0;
  let totalOpenDebt = 0;

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;
    nonCancelledInvoicesCount += 1;
    const billed = Number(inv.total_amount ?? 0);
    const paid = Number(inv.paid_amount ?? 0);
    const debt = billed - paid;
    totalBilled += billed;
    totalPaid += paid;
    totalOpenDebt += debt;
    if (debt > 0) openInvoicesCount += 1;
  }

  return {
    createdAt: snapshot.createdAt,
    projectRef: snapshot.projectRef,
    tableCounts,
    roleCounts,
    activeClassesCount,
    activeEnrollmentsCount,
    nonCancelledInvoicesCount,
    openInvoicesCount,
    totalBilled,
    totalPaid,
    totalOpenDebt,
    skippedTables: Object.keys(snapshot.skippedTables),
    errorTables: Object.keys(snapshot.errors),
  };
}
