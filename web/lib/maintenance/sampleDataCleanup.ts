import type { SupabaseClient } from '@supabase/supabase-js';

export const PROTECTED_ROLES = ['owner', 'super_admin', 'admin', 'staff'] as const;
export const TARGET_CLEANUP_ROLES = ['student', 'parent', 'teacher', 'tutor'] as const;

export interface CleanupOptions {
  keepTeachers?: boolean;
  excludeEmails?: string[];
}

export interface CleanupProfileSummary {
  id: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  role: string;
}

export interface SampleDataCleanupPlan {
  preservedProfiles: CleanupProfileSummary[];
  targetProfiles: CleanupProfileSummary[];
  classes: Array<{ id: string; name: string }>;
  counts: {
    students: number;
    parents: number;
    teachers: number;
    tutors: number;
    classes: number;
    enrollments: number;
    timetableSlots: number;
    attendance: number;
    grades: number;
    invoices: number;
    payments: number;
    parentLinks: number;
    importLogs: number;
  };
}

export interface SampleDataCleanupResult {
  deletedProfiles: number;
  deletedAuthUsers: number;
  deletedClasses: number;
  plan: SampleDataCleanupPlan;
}

async function countTable(supabase: SupabaseClient, table: string): Promise<number> {
  const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
  if (error) {
    throw new Error(`Không thể đếm bảng ${table}: ${error.message}`);
  }
  return count || 0;
}

export async function buildSampleDataCleanupPlan(
  supabase: SupabaseClient,
  options: CleanupOptions = {}
): Promise<SampleDataCleanupPlan> {
  const excludeEmailSet = new Set(
    (options.excludeEmails || []).map((e) => e.trim().toLowerCase()).filter(Boolean)
  );

  const [profilesRes, classesRes] = await Promise.all([
    supabase.from('profiles').select('id, user_id, full_name, email, role').order('role'),
    supabase.from('classes').select('id, name').order('name'),
  ]);

  if (profilesRes.error) {
    throw new Error(`Không thể đọc profiles: ${profilesRes.error.message}`);
  }
  if (classesRes.error) {
    throw new Error(`Không thể đọc classes: ${classesRes.error.message}`);
  }

  const allProfiles = (profilesRes.data || []) as CleanupProfileSummary[];
  const preservedProfiles: CleanupProfileSummary[] = [];
  const targetProfiles: CleanupProfileSummary[] = [];

  for (const p of allProfiles) {
    const emailLower = (p.email || '').trim().toLowerCase();
    const isProtectedRole = (PROTECTED_ROLES as readonly string[]).includes(p.role);
    const isKeptTeacher = Boolean(
      options.keepTeachers && (p.role === 'teacher' || p.role === 'tutor')
    );
    const isExcluded = Boolean(emailLower && excludeEmailSet.has(emailLower));

    if (isProtectedRole || isKeptTeacher || isExcluded) {
      preservedProfiles.push(p);
    } else if ((TARGET_CLEANUP_ROLES as readonly string[]).includes(p.role)) {
      targetProfiles.push(p);
    } else {
      preservedProfiles.push(p);
    }
  }

  const [
    enrollments,
    timetableSlots,
    attendance,
    grades,
    invoices,
    payments,
    parentLinks,
    importLogs,
  ] = await Promise.all([
    countTable(supabase, 'enrollments'),
    countTable(supabase, 'timetable_slots'),
    countTable(supabase, 'attendance'),
    countTable(supabase, 'grades'),
    countTable(supabase, 'invoices'),
    countTable(supabase, 'payments'),
    countTable(supabase, 'parent_student_links'),
    countTable(supabase, 'import_logs'),
  ]);

  const classes = (classesRes.data || []) as Array<{ id: string; name: string }>;

  return {
    preservedProfiles,
    targetProfiles,
    classes,
    counts: {
      students: targetProfiles.filter((p) => p.role === 'student').length,
      parents: targetProfiles.filter((p) => p.role === 'parent').length,
      teachers: targetProfiles.filter((p) => p.role === 'teacher').length,
      tutors: targetProfiles.filter((p) => p.role === 'tutor').length,
      classes: classes.length,
      enrollments,
      timetableSlots,
      attendance,
      grades,
      invoices,
      payments,
      parentLinks,
      importLogs,
    },
  };
}

async function deleteAllRows(supabase: SupabaseClient, table: string, idColumn = 'id') {
  const { error } = await supabase
    .from(table)
    .delete()
    .neq(idColumn, '00000000-0000-0000-0000-000000000000');
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return;
    }
    throw new Error(`Lỗi khi xóa bảng ${table}: ${error.message}`);
  }
}

export async function executeSampleDataCleanup(
  supabase: SupabaseClient,
  options: CleanupOptions = {}
): Promise<SampleDataCleanupResult> {
  const plan = await buildSampleDataCleanupPlan(supabase, options);

  // Clear operational tables in reverse FK order (preserving settings, academic_years, semesters, subjects, permissions)
  for (const table of [
    'payment_refund_allocations',
    'payment_refunds',
    'payment_allocations',
    'payments',
    'invoice_items',
    'invoices',
    'student_tuition_discounts',
    'class_tuition_rates',
    'student_accounts',
    'enrollment_events',
    'enrollments',
    'student_requests',
    'attendance',
    'grades',
    'timetable_slots',
    'guardians',
    'parent_student_links',
    'user_device_tokens',
    'import_errors',
    'import_logs',
  ]) {
    await deleteAllRows(supabase, table);
  }

  if (plan.classes.length > 0) {
    await supabase
      .from('classes')
      .delete()
      .in(
        'id',
        plan.classes.map((c) => c.id)
      );
  }

  const targetProfileIds = plan.targetProfiles.map((p) => p.id);
  const targetAuthIds = plan.targetProfiles
    .map((p) => p.user_id)
    .filter((id): id is string => Boolean(id));

  if (targetProfileIds.length > 0) {
    await supabase.from('student_profiles').delete().in('profile_id', targetProfileIds);
    await supabase.from('teacher_profiles').delete().in('profile_id', targetProfileIds);
    await supabase.from('user_activity_logs').delete().in('user_id', targetProfileIds);
    const { error: profErr } = await supabase.from('profiles').delete().in('id', targetProfileIds);
    if (profErr) {
      throw new Error(`Lỗi khi xóa profiles mẫu: ${profErr.message}`);
    }
  }

  let deletedAuthUsers = 0;
  for (const authId of targetAuthIds) {
    const { error: authErr } = await supabase.auth.admin.deleteUser(authId);
    if (!authErr) {
      deletedAuthUsers += 1;
    }
  }

  return {
    deletedProfiles: targetProfileIds.length,
    deletedAuthUsers,
    deletedClasses: plan.classes.length,
    plan,
  };
}
