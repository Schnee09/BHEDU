import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';
import { classifyStudentDuplicate } from '@/lib/students/duplicateCheck';
import { generateUserEmailSlug, splitFullName } from '@/lib/utils/names';
import {
  TONG_HOP_SOURCE_SYSTEM,
  type ParsedClassRecord,
  type ParsedEnrollmentRecord,
  type ParsedInvoiceRecord,
  type ParsedStudentRecord,
  type TongHopIssue,
  type TongHopParsedWorkbook,
} from './tongHopParser';

export interface PreviewActionItem<T> {
  action: 'create' | 'reuse' | 'skip' | 'conflict';
  existingId?: string;
  existingLabel?: string;
  reason?: string;
  record: T;
}

export interface DuplicateStudentWarning {
  rowNumber: number;
  studentCode: string;
  fullName: string;
  phone: string | null;
  source: 'in_file' | 'database';
  severity: 'high' | 'medium' | 'low';
  reasons: string[];
  isLikelySibling: boolean;
  existingId?: string;
  existingCode?: string | null;
  existingName?: string | null;
}

export interface ParentGroupPlan {
  phone: string;
  displayName: string;
  studentCodes: string[];
  action: 'create' | 'reuse';
  existingParentId?: string;
}

export interface TimetableSlotPlan {
  classCode: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  action: 'create' | 'reuse' | 'skip';
  existingSlotId?: string;
  reason?: string;
}

export interface TongHopDryRunPreview {
  fileHash: string;
  availableClasses: TongHopParsedWorkbook['availableClasses'];
  availableTeachers: string[];
  appliedFilters: TongHopParsedWorkbook['appliedFilters'];
  teachers: PreviewActionItem<{ displayName: string; lookupKey: string }>[];
  classes: PreviewActionItem<ParsedClassRecord>[];
  timetableSlots: TimetableSlotPlan[];
  students: PreviewActionItem<ParsedStudentRecord>[];
  parents: ParentGroupPlan[];
  enrollments: PreviewActionItem<ParsedEnrollmentRecord>[];
  invoices: PreviewActionItem<ParsedInvoiceRecord>[];
  duplicateWarnings: DuplicateStudentWarning[];
  issues: TongHopIssue[];
  financePreview: TongHopParsedWorkbook['financePreview'];
  summary: {
    teachersToCreate: number;
    teachersToReuse: number;
    classesToCreate: number;
    classesToReuse: number;
    slotsToCreate: number;
    slotsToReuse: number;
    studentsToCreate: number;
    studentsToReuse: number;
    parentsToCreate: number;
    parentsToReuse: number;
    enrollmentsToCreate: number;
    enrollmentsToReuse: number;
    invoicesToCreate: number;
    invoicesToReuse: number;
    openDebtCount: number;
    totalRemainingDebt: number;
    errorCount: number;
    warningCount: number;
    duplicateWarningCount: number;
    canExecute: boolean;
  };
}

export interface TongHopBatchManifest {
  version: 1;
  fileHash: string;
  fileName: string;
  filters: TongHopParsedWorkbook['appliedFilters'];
  createdTeacherProfileIds: string[];
  createdTeacherAuthUserIds: string[];
  createdClassIds: string[];
  createdTimetableSlotIds: string[];
  createdStudentProfileIds: string[];
  createdStudentAuthUserIds: string[];
  createdParentProfileIds: string[];
  createdParentAuthUserIds: string[];
  createdParentLinkIds: string[];
  createdEnrollmentIds: string[];
  createdInvoiceIds?: string[];
  createdPaymentIds?: string[];
  reusedCounts: {
    teachers: number;
    classes: number;
    timetableSlots: number;
    students: number;
    parents: number;
    parentLinks: number;
    enrollments: number;
    invoices?: number;
  };
  rolledBackAt?: string;
  rolledBackBy?: string;
}

export interface TongHopExecuteResult {
  batchId: string;
  status: 'completed';
  manifest: TongHopBatchManifest;
  errorCount: number;
  warningCount: number;
  issues: TongHopIssue[];
}

export interface TongHopBatchSummary {
  id: string;
  fileName: string | null;
  status: string;
  totalRows: number;
  successCount: number;
  errorCount: number;
  warningCount: number;
  startedAt: string;
  completedAt: string | null;
  manifest: TongHopBatchManifest | null;
}

function normText(value?: string | null): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normPhoneDigits(value?: string | null): string {
  let digits = (value || '').replace(/\D/g, '');
  if (digits.startsWith('84') && (digits.length === 11 || digits.length === 12)) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

function buildCanonicalClassName(cls: ParsedClassRecord): string {
  const schedulePart = cls.scheduleLabel ? ` — ${cls.scheduleLabel}` : '';
  return `${cls.classCode}${schedulePart} — ${cls.teacherDisplayName}`.slice(0, 250);
}

function classNameMatchesCode(name: string | null | undefined, classCode: string): boolean {
  const upper = (name || '').trim().toUpperCase();
  const target = classCode.trim().toUpperCase();
  return (
    upper === target ||
    upper.startsWith(`${target} `) ||
    upper.startsWith(`${target}—`) ||
    upper.startsWith(`${target}-`) ||
    upper.startsWith(`[${target}]`)
  );
}

function findMatchingTeacher<T extends { id: string; full_name: string | null }>(
  teachers: T[],
  displayName: string,
  lookupKey: string
): { match?: T; ambiguous?: boolean } {
  const exactNorm = normText(displayName);
  const exact = teachers.filter((t) => normText(t.full_name) === exactNorm);
  if (exact.length === 1) return { match: exact[0] };

  if (!lookupKey) return {};
  const byFullLookup = teachers.filter((t) => normText(t.full_name) === lookupKey);
  if (byFullLookup.length === 1) return { match: byFullLookup[0] };

  const suffixMatches = teachers.filter((t) => {
    const full = normText(t.full_name);
    return full === lookupKey || full.endsWith(` ${lookupKey}`);
  });
  if (suffixMatches.length === 1) return { match: suffixMatches[0] };
  if (suffixMatches.length > 1) return { ambiguous: true };
  return {};
}

async function fetchAllRows<T = any>(buildQuery: () => any): Promise<T[]> {
  const PAGE_SIZE = 1000;
  const firstQuery = buildQuery();
  if (typeof firstQuery.range !== 'function') {
    const { data, error } = await firstQuery;
    if (error) {
      throw new Error(`Không thể đọc dữ liệu đối chiếu từ hệ thống: ${error.message}`);
    }
    return (data || []) as T[];
  }

  const all: T[] = [];
  let from = 0;
  while (true) {
    const query = from === 0 ? firstQuery : buildQuery();
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) {
      throw new Error(`Không thể đọc dữ liệu đối chiếu từ hệ thống: ${error.message}`);
    }
    const batch = (data || []) as T[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all;
}

async function loadExistingReferenceData(supabase: SupabaseClient) {
  const [
    academicYears,
    subjects,
    teachers,
    students,
    parents,
    classes,
    timetableSlots,
    enrollments,
    parentLinks,
    invoices,
  ] = await Promise.all([
    fetchAllRows(() => supabase.from('academic_years').select('id, name, is_current')),
    fetchAllRows(() => supabase.from('subjects').select('id, name, code').is('deleted_at', null)),
    fetchAllRows(() =>
      supabase
        .from('profiles')
        .select('id, full_name, email, role, teacher_code')
        .in('role', ['teacher', 'tutor'])
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase
        .from('profiles')
        .select(
          'id, full_name, student_code, student_id, phone, email, personal_email, grade_level, status'
        )
        .eq('role', 'student')
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase
        .from('profiles')
        .select('id, full_name, phone, email')
        .eq('role', 'parent')
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase
        .from('classes')
        .select(
          'id, name, teacher_id, academic_year_id, subject_id, schedule, status, capacity, max_capacity'
        )
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase
        .from('timetable_slots')
        .select('id, class_id, day_of_week, start_time, end_time')
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase
        .from('enrollments')
        .select(
          'id, student_id, class_id, status, enrollment_date, end_date, source_system, source_key'
        )
        .is('deleted_at', null)
    ),
    fetchAllRows(() =>
      supabase.from('parent_student_links').select('id, parent_id, student_id, status')
    ),
    fetchAllRows(() =>
      supabase
        .from('invoices')
        .select(
          'id, invoice_number, student_id, class_id, billing_period, status, total_amount, paid_amount'
        )
    ),
  ]);

  return {
    academicYears,
    subjects,
    teachers,
    students,
    parents,
    classes,
    timetableSlots,
    enrollments,
    parentLinks,
    invoices: invoices.filter((inv) => inv.status !== 'cancelled'),
  };
}

/**
 * Perform a non-mutating Dry-Run Preview comparing parsed Tong_Hop data against live database rows.
 */
export async function buildTongHopDryRunPreview(
  supabase: SupabaseClient,
  parsed: TongHopParsedWorkbook
): Promise<TongHopDryRunPreview> {
  const ref = await loadExistingReferenceData(supabase);
  const issues = [...parsed.issues];
  const duplicateWarnings: DuplicateStudentWarning[] = [];

  for (const dup of parsed.inFileDuplicateGroups) {
    duplicateWarnings.push({
      rowNumber: dup.rows[0] ?? 0,
      studentCode: dup.studentCodes.join(', '),
      fullName: dup.fullName,
      phone: null,
      source: 'in_file',
      severity: dup.reason === 'phone_and_name' ? 'high' : 'low',
      reasons: [dup.reason],
      isLikelySibling: false,
    });
  }

  // 1. Teachers preview
  const uniqueTeachers = new Map<string, { displayName: string; lookupKey: string }>();
  for (const cls of parsed.classes) {
    if (!uniqueTeachers.has(cls.teacherDisplayName)) {
      uniqueTeachers.set(cls.teacherDisplayName, {
        displayName: cls.teacherDisplayName,
        lookupKey: cls.teacherLookupKey,
      });
    }
  }
  const teacherPlans: PreviewActionItem<{ displayName: string; lookupKey: string }>[] = [];
  for (const t of uniqueTeachers.values()) {
    const matched = findMatchingTeacher(ref.teachers, t.displayName, t.lookupKey);
    if (matched.match) {
      teacherPlans.push({
        action: 'reuse',
        existingId: matched.match.id,
        existingLabel: matched.match.full_name || matched.match.email || t.displayName,
        record: t,
      });
    } else {
      if (matched.ambiguous) {
        issues.push({
          sheet: 'DANH MỤC LỚP',
          row: 0,
          field: 'Giáo viên',
          severity: 'warning',
          code: 'AMBIGUOUS_TEACHER',
          message: `Tên giáo viên "${t.displayName}" trùng nhiều hồ sơ trong DB; sẽ tạo hồ sơ riêng nếu chạy import`,
        });
      }
      teacherPlans.push({
        action: 'create',
        reason: matched.ambiguous
          ? 'Trùng tên nhiều giáo viên, cần tạo mới hoặc chọn tay'
          : 'Chưa có trong hệ thống',
        record: t,
      });
    }
  }

  // 2. Classes & Timetable slots preview
  const classPlans: PreviewActionItem<ParsedClassRecord>[] = [];
  const slotPlans: TimetableSlotPlan[] = [];
  const classIdByCode = new Map<string, string>();

  for (const cls of parsed.classes) {
    const existingClass = ref.classes.find((c) => classNameMatchesCode(c.name, cls.classCode));
    if (existingClass) {
      classIdByCode.set(cls.classCode, existingClass.id);
      classPlans.push({
        action: 'reuse',
        existingId: existingClass.id,
        existingLabel: existingClass.name,
        record: cls,
      });
    } else {
      const subjectMatch = ref.subjects.find((s) => normText(s.name) === normText(cls.subjectName));
      if (cls.subjectName && !subjectMatch) {
        issues.push({
          sheet: 'DANH MỤC LỚP',
          row: cls.rowNumber,
          field: 'Môn',
          severity: 'warning',
          code: 'UNKNOWN_SUBJECT',
          message: `Chưa tìm thấy môn "${cls.subjectName}" cho lớp ${cls.classCode}; sẽ tạo lớp không gắn môn nếu tiếp tục`,
        });
      }
      classPlans.push({
        action: 'create',
        reason: 'Lớp mới từ DANH MỤC LỚP',
        record: cls,
      });
    }

    if (cls.status === 'active' && cls.daysOfWeek.length > 0 && cls.startTime && cls.endTime) {
      for (const day of cls.daysOfWeek) {
        const existingSlot = existingClass
          ? ref.timetableSlots.find(
              (s) =>
                s.class_id === existingClass.id &&
                s.day_of_week === day &&
                String(s.start_time).slice(0, 5) === cls.startTime
            )
          : undefined;
        slotPlans.push({
          classCode: cls.classCode,
          dayOfWeek: day,
          startTime: cls.startTime,
          endTime: cls.endTime,
          action: existingSlot ? 'reuse' : 'create',
          existingSlotId: existingSlot?.id,
        });
      }
    }
  }

  // 3. Students + DB duplicate checks preview
  const studentByCodeMap = new Map<string, (typeof ref.students)[number]>();
  for (const s of ref.students) {
    if (s.student_code) studentByCodeMap.set(s.student_code.trim().toUpperCase(), s);
  }

  const studentPlans: PreviewActionItem<ParsedStudentRecord>[] = [];
  const matchedStudentIdByCode = new Map<string, string>();

  for (const stu of parsed.students) {
    const exactMatch =
      studentByCodeMap.get(stu.studentCode) ||
      (stu.legacyCode ? studentByCodeMap.get(stu.legacyCode) : undefined);

    if (exactMatch) {
      matchedStudentIdByCode.set(stu.studentCode, exactMatch.id);
      studentPlans.push({
        action: 'reuse',
        existingId: exactMatch.id,
        existingLabel: `${exactMatch.student_code} — ${exactMatch.full_name}`,
        record: stu,
      });
      continue;
    }

    // Check potential duplicates in DB by phone / full_name
    for (const dbStu of ref.students) {
      const candidate = classifyStudentDuplicate(dbStu, {
        full_name: stu.fullName,
        student_code: stu.studentCode,
        phone: stu.phone,
      });
      if (candidate) {
        const isLikelySibling =
          candidate.reasons.includes('phone') &&
          !candidate.reasons.includes('full_name') &&
          !candidate.reasons.includes('student_code');
        duplicateWarnings.push({
          rowNumber: stu.rowNumber,
          studentCode: stu.rawCode,
          fullName: stu.fullName,
          phone: stu.phone,
          source: 'database',
          severity: isLikelySibling ? 'low' : candidate.severity,
          reasons: candidate.reasons,
          isLikelySibling,
          existingId: candidate.id,
          existingCode: candidate.student_code,
          existingName: candidate.full_name,
        });
        break;
      }
    }

    studentPlans.push({
      action: 'create',
      reason: 'Học sinh mới (chưa kích hoạt tài khoản đăng nhập)',
      record: stu,
    });
  }

  // 4. Parents grouped by normalized phone
  const parentGroupMap = new Map<
    string,
    { studentCodes: string[]; names: string[]; zaloNames: string[] }
  >();
  for (const stu of parsed.students) {
    if (!stu.phone) continue;
    const entry = parentGroupMap.get(stu.phone) || { studentCodes: [], names: [], zaloNames: [] };
    entry.studentCodes.push(stu.studentCode);
    entry.names.push(stu.fullName);
    if (stu.zaloName) entry.zaloNames.push(stu.zaloName);
    parentGroupMap.set(stu.phone, entry);
  }

  const parentPlans: ParentGroupPlan[] = [];
  for (const [phone, group] of parentGroupMap.entries()) {
    const existingParent = ref.parents.find(
      (p) =>
        normPhoneDigits(p.phone) === phone ||
        (p.email || '').toLowerCase() === `ph.${phone}@parent.bhedu.vn`
    );
    const displayName = group.zaloNames[0] || `Phụ huynh ${group.names.slice(0, 2).join(', ')}`;
    parentPlans.push({
      phone,
      displayName,
      studentCodes: group.studentCodes,
      action: existingParent ? 'reuse' : 'create',
      existingParentId: existingParent?.id,
    });
  }

  // 5. Enrollments preview
  const enrollmentPlans: PreviewActionItem<ParsedEnrollmentRecord>[] = [];
  for (const enr of parsed.enrollments) {
    const sourceKey = `${enr.classCode}:${enr.studentCode}:${enr.enrollmentDate}`;
    const existingBySourceKey = ref.enrollments.find(
      (e) => e.source_system === TONG_HOP_SOURCE_SYSTEM && e.source_key === sourceKey
    );
    const resolvedStudentId = matchedStudentIdByCode.get(enr.studentCode);
    const resolvedClassId = classIdByCode.get(enr.classCode);
    const existingActiveSameClass =
      resolvedStudentId && resolvedClassId
        ? ref.enrollments.find(
            (e) =>
              e.student_id === resolvedStudentId &&
              e.class_id === resolvedClassId &&
              e.status === 'enrolled'
          )
        : undefined;

    const existing = existingBySourceKey || existingActiveSameClass;
    if (existing) {
      enrollmentPlans.push({
        action: 'reuse',
        existingId: existing.id,
        reason: existingBySourceKey
          ? 'Đã nhập trước đó (idempotent source_key)'
          : 'Học sinh đang ghi danh lớp này',
        record: enr,
      });
    } else {
      enrollmentPlans.push({
        action: 'create',
        record: enr,
      });
    }
  }

  // 6. Invoices / open debt preview
  const invoicePlans: PreviewActionItem<ParsedInvoiceRecord>[] = [];
  for (const inv of parsed.invoices || []) {
    const resolvedStudentId = matchedStudentIdByCode.get(inv.studentCode);
    const resolvedClassId = classIdByCode.get(inv.classCode);
    const existingByNumber = ref.invoices.find(
      (row) => row.invoice_number?.toUpperCase() === inv.itemCode.toUpperCase()
    );
    const existingByPeriod =
      resolvedStudentId && resolvedClassId
        ? ref.invoices.find(
            (row) =>
              row.student_id === resolvedStudentId &&
              row.class_id === resolvedClassId &&
              row.billing_period === inv.billingPeriod
          )
        : undefined;
    const existing = existingByNumber || existingByPeriod;

    if (existing) {
      invoicePlans.push({
        action: 'reuse',
        existingId: existing.id,
        existingLabel: existing.invoice_number,
        reason: existingByNumber
          ? 'Đã có hóa đơn cùng mã khoản'
          : 'Đã có hóa đơn cùng lớp & kỳ học phí',
        record: inv,
      });
    } else {
      invoicePlans.push({
        action: 'create',
        record: inv,
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const invoicesToCreateList = invoicePlans.filter((x) => x.action === 'create');

  return {
    fileHash: parsed.fileHash,
    availableClasses: parsed.availableClasses,
    availableTeachers: parsed.availableTeachers,
    appliedFilters: parsed.appliedFilters,
    teachers: teacherPlans,
    classes: classPlans,
    timetableSlots: slotPlans,
    students: studentPlans,
    parents: parentPlans,
    enrollments: enrollmentPlans,
    invoices: invoicePlans,
    duplicateWarnings,
    issues,
    financePreview: parsed.financePreview,
    summary: {
      teachersToCreate: teacherPlans.filter((x) => x.action === 'create').length,
      teachersToReuse: teacherPlans.filter((x) => x.action === 'reuse').length,
      classesToCreate: classPlans.filter((x) => x.action === 'create').length,
      classesToReuse: classPlans.filter((x) => x.action === 'reuse').length,
      slotsToCreate: slotPlans.filter((x) => x.action === 'create').length,
      slotsToReuse: slotPlans.filter((x) => x.action === 'reuse').length,
      studentsToCreate: studentPlans.filter((x) => x.action === 'create').length,
      studentsToReuse: studentPlans.filter((x) => x.action === 'reuse').length,
      parentsToCreate: parentPlans.filter((x) => x.action === 'create').length,
      parentsToReuse: parentPlans.filter((x) => x.action === 'reuse').length,
      enrollmentsToCreate: enrollmentPlans.filter((x) => x.action === 'create').length,
      enrollmentsToReuse: enrollmentPlans.filter((x) => x.action === 'reuse').length,
      invoicesToCreate: invoicesToCreateList.length,
      invoicesToReuse: invoicePlans.filter((x) => x.action === 'reuse').length,
      openDebtCount: invoicePlans.filter((x) => x.record.remainingDebt > 0).length,
      totalRemainingDebt: invoicePlans.reduce((sum, x) => sum + x.record.remainingDebt, 0),
      errorCount,
      warningCount,
      duplicateWarningCount: duplicateWarnings.filter((d) => !d.isLikelySibling).length,
      canExecute: errorCount === 0 && parsed.classes.length > 0,
    },
  };
}

async function createPlaceholderAuthProfile(
  supabase: SupabaseClient,
  params: {
    role: 'teacher' | 'student' | 'parent';
    fullName: string;
    email: string;
    phone?: string | null;
    address?: string | null;
    studentCode?: string | null;
    gradeLevel?: string | null;
    enrollmentDate?: string | null;
    notes?: string | null;
    createdBy: string;
  }
): Promise<{ profileId: string; authUserId: string }> {
  const { first_name, last_name } = splitFullName(params.fullName);
  const randomPassword = `${crypto.randomBytes(18).toString('hex')}Aa1!`;

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: params.email,
    password: randomPassword,
    email_confirm: false,
    app_metadata: {
      provisioned_by_admin: true,
      source_system: TONG_HOP_SOURCE_SYSTEM,
    },
    user_metadata: {
      first_name,
      last_name,
      full_name: params.fullName,
      role: params.role,
      student_code: params.studentCode || undefined,
    },
  });

  if (authError || !authData.user) {
    throw new Error(
      `Không thể tạo tài khoản ${params.role} (${params.email}): ${authError?.message}`
    );
  }

  const authUserId = authData.user.id;
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .upsert(
      {
        user_id: authUserId,
        first_name,
        last_name,
        full_name: params.fullName,
        email: params.email,
        role: params.role,
        phone: params.phone || null,
        address: params.address || null,
        student_code: params.role === 'student' ? params.studentCode || null : null,
        grade_level: params.role === 'student' ? params.gradeLevel || null : null,
        enrollment_date: params.role === 'student' ? params.enrollmentDate || null : null,
        status: 'active',
        account_status: 'pending',
        is_active: true,
        is_managed: true,
        notes: params.notes || null,
        created_by: params.createdBy,
      },
      { onConflict: 'user_id', ignoreDuplicates: false }
    )
    .select('id')
    .single();

  if (profileError || !profile) {
    await supabase.auth.admin.deleteUser(authUserId);
    throw new Error(
      `Không thể lưu hồ sơ ${params.role} (${params.email}): ${profileError?.message}`
    );
  }

  return { profileId: profile.id, authUserId };
}

/**
 * Execute an idempotent Tong_Hop pilot catalog import and persist batch tracking manifest for rollback.
 */
export async function executeTongHopPilotImport(
  supabase: SupabaseClient,
  parsed: TongHopParsedWorkbook,
  options: { actorId: string; fileName: string; fileSize: number; importInvoices?: boolean }
): Promise<TongHopExecuteResult> {
  const preview = await buildTongHopDryRunPreview(supabase, parsed);
  if (!preview.summary.canExecute) {
    throw new Error(
      `Không thể chạy import vì còn ${preview.summary.errorCount} lỗi dữ liệu hoặc không có lớp nào trong phạm vi lọc.`
    );
  }

  const startedAt = new Date();
  const totalRows = parsed.classes.length + parsed.students.length + parsed.enrollments.length;

  const { data: batchLog, error: batchError } = await supabase
    .from('import_logs')
    .insert({
      imported_by: options.actorId,
      import_type: 'tong_hop_catalog',
      file_name: options.fileName.slice(0, 255),
      file_size: options.fileSize,
      total_rows: totalRows,
      processed_rows: 0,
      success_count: 0,
      error_count: preview.summary.errorCount,
      warning_count: preview.summary.warningCount,
      status: 'processing',
      started_at: startedAt.toISOString(),
    })
    .select('id')
    .single();

  if (batchError || !batchLog) {
    throw new Error(`Không thể khởi tạo batch import: ${batchError?.message}`);
  }

  const batchId = batchLog.id;
  const manifest: TongHopBatchManifest = {
    version: 1,
    fileHash: parsed.fileHash,
    fileName: options.fileName,
    filters: parsed.appliedFilters,
    createdTeacherProfileIds: [],
    createdTeacherAuthUserIds: [],
    createdClassIds: [],
    createdTimetableSlotIds: [],
    createdStudentProfileIds: [],
    createdStudentAuthUserIds: [],
    createdParentProfileIds: [],
    createdParentAuthUserIds: [],
    createdParentLinkIds: [],
    createdEnrollmentIds: [],
    createdInvoiceIds: [],
    reusedCounts: {
      teachers: 0,
      classes: 0,
      timetableSlots: 0,
      students: 0,
      parents: 0,
      parentLinks: 0,
      enrollments: 0,
      invoices: 0,
    },
  };

  const ref = await loadExistingReferenceData(supabase);
  const currentYear = ref.academicYears.find((y) => y.is_current) || ref.academicYears[0] || null;
  const runtimeIssues: TongHopIssue[] = [...preview.issues];
  let successCount = 0;

  try {
    // 1. Teachers
    const teacherIdByDisplay = new Map<string, string>();
    for (const plan of preview.teachers) {
      if (plan.action === 'reuse' && plan.existingId) {
        teacherIdByDisplay.set(plan.record.displayName, plan.existingId);
        manifest.reusedCounts.teachers += 1;
        continue;
      }

      const slug = generateUserEmailSlug(plan.record.displayName) || 'teacher';
      let email = `${slug}@teacher.bhedu.vn`;
      for (let suffix = 1; suffix <= 100; suffix += 1) {
        const { data: dup } = await supabase
          .from('profiles')
          .select('id')
          .eq('email', email)
          .maybeSingle();
        if (!dup) break;
        if (suffix === 100) {
          throw new Error(`Không thể sinh email duy nhất cho giáo viên ${plan.record.displayName}`);
        }
        email = `${slug}.${suffix + 1}@teacher.bhedu.vn`;
      }

      const created = await createPlaceholderAuthProfile(supabase, {
        role: 'teacher',
        fullName: plan.record.displayName,
        email,
        notes: `Imported from Tong_Hop batch ${batchId}`,
        createdBy: options.actorId,
      });
      manifest.createdTeacherProfileIds.push(created.profileId);
      manifest.createdTeacherAuthUserIds.push(created.authUserId);
      teacherIdByDisplay.set(plan.record.displayName, created.profileId);
      successCount += 1;
    }

    // 2. Classes & Timetable slots
    const activeEnrollCountByClassCode = new Map<string, number>();
    for (const enr of parsed.enrollments) {
      if (enr.mappedStatus === 'enrolled') {
        activeEnrollCountByClassCode.set(
          enr.classCode,
          (activeEnrollCountByClassCode.get(enr.classCode) || 0) + 1
        );
      }
    }

    const existingEnrolledByClassId = new Map<string, number>();
    for (const existingEnr of ref.enrollments) {
      if (existingEnr.status === 'enrolled' && existingEnr.class_id) {
        existingEnrolledByClassId.set(
          existingEnr.class_id,
          (existingEnrolledByClassId.get(existingEnr.class_id) || 0) + 1
        );
      }
    }

    const classIdByCode = new Map<string, string>();
    for (const plan of preview.classes) {
      const cls = plan.record;
      let classId = plan.existingId;
      const incomingActiveCount = activeEnrollCountByClassCode.get(cls.classCode) || 0;
      const targetCapacity = Math.max(25, incomingActiveCount + 5);

      if (plan.action === 'reuse' && classId) {
        manifest.reusedCounts.classes += 1;
        const existingClass = ref.classes.find((c) => c.id === classId);
        const currentEffectiveCap = existingClass?.capacity ?? existingClass?.max_capacity ?? 12;
        const existingActiveCount = existingEnrolledByClassId.get(classId) || 0;
        const requiredCap = Math.max(incomingActiveCount, existingActiveCount);
        if (currentEffectiveCap < requiredCap) {
          const bumpedCapacity = Math.max(25, requiredCap + 5);
          const { error: capErr } = await supabase
            .from('classes')
            .update({ capacity: bumpedCapacity, max_capacity: bumpedCapacity })
            .eq('id', classId);
          if (capErr) {
            throw new Error(`Lỗi cập nhật sĩ số lớp ${cls.classCode}: ${capErr.message}`);
          }
        }
      } else {
        const subject = ref.subjects.find((s) => normText(s.name) === normText(cls.subjectName));
        const year = ref.academicYears.find((y) => y.name === cls.academicYear) || currentYear;
        const teacherId = teacherIdByDisplay.get(cls.teacherDisplayName) || null;
        const { data: insertedClass, error: clsErr } = await supabase
          .from('classes')
          .insert({
            name: buildCanonicalClassName(cls),
            teacher_id: teacherId,
            academic_year_id: year?.id || null,
            subject_id: subject?.id || null,
            grade_level: cls.gradeLevel || null,
            schedule: cls.scheduleLabel || null,
            sessions_per_week: Math.max(cls.daysOfWeek.length, 1),
            capacity: targetCapacity,
            max_capacity: targetCapacity,
            status: cls.status,
            created_by: options.actorId,
          })
          .select('id')
          .single();

        if (clsErr || !insertedClass) {
          throw new Error(`Lỗi tạo lớp ${cls.classCode}: ${clsErr?.message}`);
        }
        const newClassId = insertedClass.id as string;
        classId = newClassId;
        manifest.createdClassIds.push(newClassId);
        successCount += 1;
      }
      classIdByCode.set(cls.classCode, classId!);
    }

    // Timetable slots
    for (const slotPlan of preview.timetableSlots) {
      if (slotPlan.action === 'reuse') {
        manifest.reusedCounts.timetableSlots += 1;
        continue;
      }
      if (slotPlan.action !== 'create') continue;
      const classId = classIdByCode.get(slotPlan.classCode);
      const cls = parsed.classes.find((c) => c.classCode === slotPlan.classCode);
      if (!classId || !cls) continue;
      const subject = ref.subjects.find((s) => normText(s.name) === normText(cls.subjectName));
      const teacherId = teacherIdByDisplay.get(cls.teacherDisplayName) || null;

      const { data: existingSlot } = await supabase
        .from('timetable_slots')
        .select('id')
        .eq('class_id', classId)
        .eq('day_of_week', slotPlan.dayOfWeek)
        .eq('start_time', `${slotPlan.startTime}:00`)
        .is('deleted_at', null)
        .maybeSingle();

      if (existingSlot) {
        manifest.reusedCounts.timetableSlots += 1;
        continue;
      }

      const { data: slotRow, error: slotErr } = await supabase
        .from('timetable_slots')
        .insert({
          class_id: classId,
          subject_id: subject?.id || null,
          teacher_id: teacherId,
          day_of_week: slotPlan.dayOfWeek,
          start_time: `${slotPlan.startTime}:00`,
          end_time: `${slotPlan.endTime}:00`,
          notes: `Imported from Tong_Hop (${cls.classCode}) batch ${batchId}`,
          created_by: options.actorId,
        })
        .select('id')
        .single();

      if (slotErr || !slotRow) {
        runtimeIssues.push({
          sheet: 'DANH MỤC LỚP',
          row: cls.rowNumber,
          field: 'Lịch học',
          severity: 'warning',
          code: 'TIMETABLE_INSERT_WARNING',
          message: `Không thể tạo slot lịch cho lớp ${cls.classCode}: ${slotErr?.message}`,
        });
      } else {
        manifest.createdTimetableSlotIds.push(slotRow.id);
      }
    }

    // 3. Students
    const studentIdByCode = new Map<string, string>();
    for (const plan of preview.students) {
      const stu = plan.record;
      if (plan.action === 'reuse' && plan.existingId) {
        studentIdByCode.set(stu.studentCode, plan.existingId);
        manifest.reusedCounts.students += 1;
        continue;
      }

      const email = `${stu.studentCode.toLowerCase()}@student.bhedu.vn`;
      const created = await createPlaceholderAuthProfile(supabase, {
        role: 'student',
        fullName: stu.fullName,
        email,
        phone: stu.phone,
        address: stu.address,
        studentCode: stu.studentCode,
        notes: [
          stu.school ? `Trường: ${stu.school}` : null,
          stu.nationalId ? `CCCD/ĐD: ${stu.nationalId}` : null,
          `Tong_Hop batch ${batchId}`,
        ]
          .filter(Boolean)
          .join(' | '),
        createdBy: options.actorId,
      });

      manifest.createdStudentProfileIds.push(created.profileId);
      manifest.createdStudentAuthUserIds.push(created.authUserId);
      studentIdByCode.set(stu.studentCode, created.profileId);
      successCount += 1;
    }

    // 4. Parents & Approved Links (grouped by normalized phone)
    for (const parentPlan of preview.parents) {
      let parentId = parentPlan.existingParentId;
      if (parentPlan.action === 'reuse' && parentId) {
        manifest.reusedCounts.parents += 1;
      } else {
        const email = `ph.${parentPlan.phone}@parent.bhedu.vn`;
        const created = await createPlaceholderAuthProfile(supabase, {
          role: 'parent',
          fullName: parentPlan.displayName,
          email,
          phone: parentPlan.phone,
          notes: `Imported from Tong_Hop batch ${batchId}`,
          createdBy: options.actorId,
        });
        parentId = created.profileId;
        manifest.createdParentProfileIds.push(created.profileId);
        manifest.createdParentAuthUserIds.push(created.authUserId);
      }

      for (const code of parentPlan.studentCodes) {
        const studentId = studentIdByCode.get(code);
        if (!studentId || !parentId) continue;

        const existingLink = ref.parentLinks.find(
          (l) => l.parent_id === parentId && l.student_id === studentId
        );
        if (existingLink) {
          manifest.reusedCounts.parentLinks += 1;
          continue;
        }

        const { data: linkRow, error: linkErr } = await supabase
          .from('parent_student_links')
          .insert({
            parent_id: parentId,
            student_id: studentId,
            relationship: 'guardian',
            status: 'approved',
            reviewed_by: options.actorId,
            reviewed_at: new Date().toISOString(),
            can_view_grades: true,
            can_view_attendance: true,
            can_view_finance: true,
            can_view_schedule: true,
            notes: `Auto-linked by phone ${parentPlan.phone} (batch ${batchId})`,
          })
          .select('id')
          .single();

        if (linkErr || !linkRow) {
          runtimeIssues.push({
            sheet: 'HỌC SINH',
            row: 0,
            field: 'Phụ huynh',
            severity: 'warning',
            code: 'PARENT_LINK_WARNING',
            message: `Không thể liên kết phụ huynh ${parentPlan.phone} với ${code}: ${linkErr?.message}`,
          });
        } else {
          manifest.createdParentLinkIds.push(linkRow.id);
        }
      }
    }

    // 5. Enrollments (via enroll_student_atomic + end_enrollment_atomic when non-active)
    for (const plan of preview.enrollments) {
      const enr = plan.record;
      if (plan.action === 'reuse') {
        manifest.reusedCounts.enrollments += 1;
        continue;
      }

      const studentId = studentIdByCode.get(enr.studentCode);
      const classId = classIdByCode.get(enr.classCode);
      if (!studentId || !classId) continue;

      const sourceKey = `${enr.classCode}:${enr.studentCode}:${enr.enrollmentDate}`;
      const { data: rpcRow, error: enrErr } = await supabase.rpc('enroll_student_atomic', {
        p_student_id: studentId,
        p_class_id: classId,
        p_enrollment_date: enr.enrollmentDate,
        p_notes: enr.notes || `Tong_Hop batch ${batchId}`,
        p_source_system: TONG_HOP_SOURCE_SYSTEM,
        p_source_key: sourceKey,
        p_actor_id: options.actorId,
      });

      if (enrErr || !rpcRow) {
        runtimeIssues.push({
          sheet: 'ĐĂNG KÝ HỌC',
          row: enr.rowNumber,
          field: 'Ghi danh',
          severity: 'warning',
          code: 'ENROLLMENT_WARNING',
          message: `Bỏ qua ghi danh ${enr.studentCode} -> ${enr.classCode}: ${enrErr?.message || 'lỗi RPC'}`,
        });
        continue;
      }

      const enrollmentRecord = Array.isArray(rpcRow) ? rpcRow[0] : rpcRow;
      const enrollmentId = enrollmentRecord?.id as string | undefined;
      if (!enrollmentId) continue;

      manifest.createdEnrollmentIds.push(enrollmentId);
      successCount += 1;

      if (enr.mappedStatus !== 'enrolled') {
        const endStatus = enr.mappedStatus === 'transferred' ? 'withdrawn' : enr.mappedStatus;
        const { error: endErr } = await supabase.rpc('end_enrollment_atomic', {
          p_enrollment_id: enrollmentId,
          p_end_date: enr.endDate || enr.enrollmentDate,
          p_status: endStatus,
          p_reason: enr.notes || `Trạng thái nguồn: ${enr.rawStatus} (batch ${batchId})`,
          p_actor_id: options.actorId,
        });
        if (endErr) {
          runtimeIssues.push({
            sheet: 'ĐĂNG KÝ HỌC',
            row: enr.rowNumber,
            field: 'Trạng thái',
            severity: 'warning',
            code: 'ENROLLMENT_END_WARNING',
            message: `Không thể chốt trạng thái "${enr.rawStatus}" cho ${enr.studentCode}: ${endErr.message}`,
          });
        }
      }
    }

    // 6. Optional: Approved Invoices & Open Debt from PROD LẬP HỌC PHÍ / PROD THU TIỀN
    if (options.importInvoices && currentYear?.id && (preview.invoices || []).length > 0) {
      const accountByStudentId = new Map<
        string,
        { id: string; total_fees: number; total_paid: number; balance: number }
      >();

      for (const plan of preview.invoices) {
        if (plan.action === 'reuse') {
          manifest.reusedCounts.invoices = (manifest.reusedCounts.invoices || 0) + 1;
          continue;
        }

        const inv = plan.record;
        const studentId = studentIdByCode.get(inv.studentCode);
        const classId = classIdByCode.get(inv.classCode);
        if (!studentId || !classId) {
          runtimeIssues.push({
            sheet: 'PROD LẬP HỌC PHÍ',
            row: inv.rowNumber,
            field: 'Mã khoản',
            severity: 'warning',
            code: 'INVOICE_SKIPPED',
            message: `Bỏ qua hóa đơn ${inv.itemCode}: chưa có học sinh ${inv.studentCode} hoặc lớp ${inv.classCode}`,
          });
          continue;
        }

        let account = accountByStudentId.get(studentId);
        if (!account) {
          const { data: existingAccount } = await supabase
            .from('student_accounts')
            .select('id, total_fees, total_paid, balance')
            .eq('student_id', studentId)
            .eq('academic_year_id', currentYear.id)
            .maybeSingle();

          if (existingAccount) {
            account = {
              id: existingAccount.id,
              total_fees: Number(existingAccount.total_fees) || 0,
              total_paid: Number(existingAccount.total_paid) || 0,
              balance: Number(existingAccount.balance) || 0,
            };
          } else {
            const { data: createdAccount, error: accErr } = await supabase
              .from('student_accounts')
              .insert({
                student_id: studentId,
                academic_year_id: currentYear.id,
                balance: 0,
                total_fees: 0,
                total_paid: 0,
                status: 'active',
              })
              .select('id, total_fees, total_paid, balance')
              .single();
            if (accErr || !createdAccount) {
              throw new Error(
                `Không thể tạo tài khoản học phí cho ${inv.studentCode}: ${accErr?.message}`
              );
            }
            account = {
              id: createdAccount.id,
              total_fees: 0,
              total_paid: 0,
              balance: 0,
            };
          }
          accountByStudentId.set(studentId, account);
        }

        const dueDate = `${inv.billingMonth}-10`;
        const { data: createdInvoice, error: invErr } = await supabase
          .from('invoices')
          .insert({
            invoice_number: inv.itemCode,
            student_id: studentId,
            student_account_id: account.id,
            academic_year_id: currentYear.id,
            class_id: classId,
            billing_period: inv.billingPeriod,
            issue_date: inv.billingPeriod,
            due_date: dueDate,
            gross_amount: inv.totalAmount,
            discount_amount: 0,
            total_amount: inv.totalAmount,
            paid_amount: inv.paidAmount,
            status: inv.status,
            notes: `Tong_Hop (${inv.itemCode}) batch ${batchId}${inv.note ? ` — ${inv.note}` : ''}`,
          })
          .select('id')
          .single();

        if (invErr || !createdInvoice) {
          throw new Error(`Không thể tạo hóa đơn ${inv.itemCode}: ${invErr?.message}`);
        }

        await supabase.from('invoice_items').insert({
          invoice_id: createdInvoice.id,
          description: `Học phí tháng ${inv.billingMonth} (${inv.classCode})`,
          quantity: 1,
          unit_price: inv.totalAmount,
          total_price: inv.totalAmount,
        });

        account.total_fees += inv.totalAmount;
        account.total_paid += inv.paidAmount;
        account.balance = account.total_fees - account.total_paid;

        await supabase
          .from('student_accounts')
          .update({
            total_fees: account.total_fees,
            total_paid: account.total_paid,
            balance: account.balance,
          })
          .eq('id', account.id);

        if (inv.paidAmount > 0) {
          const { data: methodRow } = await supabase
            .from('payment_methods')
            .select('id')
            .eq('is_active', true)
            .limit(1)
            .maybeSingle();

          if (methodRow?.id) {
            const { data: paymentRow, error: payErr } = await supabase
              .from('payments')
              .insert({
                receipt_number: `TH-${inv.itemCode}`.slice(0, 50),
                student_id: studentId,
                invoice_id: createdInvoice.id,
                payment_method_id: methodRow.id,
                amount: inv.paidAmount,
                payment_date: inv.billingPeriod,
                received_by: options.actorId,
                notes: `Ghi nhận từ import Tong_Hop batch ${batchId}`,
                status: 'received',
              })
              .select('id')
              .single();

            if (!payErr && paymentRow?.id) {
              await supabase.from('payment_allocations').insert({
                payment_id: paymentRow.id,
                invoice_id: createdInvoice.id,
                amount: inv.paidAmount,
              });
              manifest.createdPaymentIds = manifest.createdPaymentIds || [];
              manifest.createdPaymentIds.push(paymentRow.id);
            } else if (payErr) {
              logger.warn('Imported invoice created without synthetic payment record', {
                invoiceId: createdInvoice.id,
                error: payErr.message,
              });
            }
          } else {
            logger.warn('No active payment method found; skipped synthetic payment for import', {
              invoiceId: createdInvoice.id,
            });
          }
        }

        manifest.createdInvoiceIds = manifest.createdInvoiceIds || [];
        manifest.createdInvoiceIds.push(createdInvoice.id);
        successCount += 1;
      }
    }

    // Persist batch manifest + issues
    const completedAt = new Date();
    const errorInserts = runtimeIssues.slice(0, 500).map((issue) => ({
      import_log_id: batchId,
      row_number: issue.row || 0,
      field_name: issue.field.slice(0, 100),
      error_type: issue.code.slice(0, 100),
      error_message: issue.message,
      severity: issue.severity,
      row_data: { sheet: issue.sheet, value: issue.value || null },
    }));

    if (errorInserts.length > 0) {
      await supabase.from('import_errors').insert(errorInserts);
    }

    await supabase.from('import_errors').insert({
      import_log_id: batchId,
      row_number: 0,
      field_name: 'batch_manifest',
      error_type: 'batch_manifest',
      error_message: `Batch ${batchId} completed`,
      severity: 'info',
      row_data: manifest,
    });

    await supabase
      .from('import_logs')
      .update({
        processed_rows: totalRows,
        success_count: successCount,
        warning_count: runtimeIssues.filter((i) => i.severity === 'warning').length,
        status: 'completed',
        error_summary: JSON.stringify(manifest),
        completed_at: completedAt.toISOString(),
        duration_seconds: Math.max(
          1,
          Math.round((completedAt.getTime() - startedAt.getTime()) / 1000)
        ),
      })
      .eq('id', batchId);

    return {
      batchId,
      status: 'completed',
      manifest,
      errorCount: runtimeIssues.filter((i) => i.severity === 'error').length,
      warningCount: runtimeIssues.filter((i) => i.severity === 'warning').length,
      issues: runtimeIssues,
    };
  } catch (err) {
    logger.error(
      'Tong_Hop pilot import failed; marking batch failed and rolling back created rows',
      {
        batchId,
        err,
      }
    );
    // Best-effort automatic rollback if mid-flight failure occurred
    try {
      await cleanupManifestEntities(supabase, manifest);
    } catch (rollbackErr) {
      logger.error('Automatic rollback after failed import also failed', { batchId, rollbackErr });
    }
    await supabase
      .from('import_logs')
      .update({
        status: 'failed',
        error_summary: err instanceof Error ? err.message : 'Lỗi không xác định khi import',
        completed_at: new Date().toISOString(),
      })
      .eq('id', batchId);
    throw err;
  }
}

async function assertDeleteOk(
  table: string,
  promise: PromiseLike<{ error: { message: string } | null }>
) {
  const result = await promise;
  if (result?.error) {
    throw new Error(`Không thể rollback dữ liệu bảng ${table}: ${result.error.message}`);
  }
}

async function cleanupManifestEntities(supabase: SupabaseClient, manifest: TongHopBatchManifest) {
  const createdPaymentIds = manifest.createdPaymentIds || [];
  if (createdPaymentIds.length > 0) {
    await assertDeleteOk(
      'payment_allocations',
      supabase.from('payment_allocations').delete().in('payment_id', createdPaymentIds)
    );
    await assertDeleteOk(
      'payments',
      supabase.from('payments').delete().in('id', createdPaymentIds)
    );
  }

  const createdInvoiceIds = manifest.createdInvoiceIds || [];
  if (createdInvoiceIds.length > 0) {
    const { data: invoiceRows } = await supabase
      .from('invoices')
      .select('id, student_account_id, total_amount, paid_amount')
      .in('id', createdInvoiceIds);

    const deltaByAccount = new Map<string, { fees: number; paid: number }>();
    for (const row of invoiceRows || []) {
      if (!row.student_account_id) continue;
      const prev = deltaByAccount.get(row.student_account_id) || { fees: 0, paid: 0 };
      prev.fees += Number(row.total_amount) || 0;
      prev.paid += Number(row.paid_amount) || 0;
      deltaByAccount.set(row.student_account_id, prev);
    }

    await assertDeleteOk(
      'invoices',
      supabase.from('invoices').delete().in('id', createdInvoiceIds)
    );

    for (const [accountId, delta] of deltaByAccount.entries()) {
      const { data: acc } = await supabase
        .from('student_accounts')
        .select('total_fees, total_paid')
        .eq('id', accountId)
        .maybeSingle();
      if (acc) {
        const nextFees = Math.max(0, (Number(acc.total_fees) || 0) - delta.fees);
        const nextPaid = Math.max(0, (Number(acc.total_paid) || 0) - delta.paid);
        const { error: accUpdateErr } = await supabase
          .from('student_accounts')
          .update({
            total_fees: nextFees,
            total_paid: nextPaid,
            balance: nextFees - nextPaid,
          })
          .eq('id', accountId);
        if (accUpdateErr) {
          throw new Error(`Không thể hoàn tác số dư tài khoản học phí: ${accUpdateErr.message}`);
        }
      }
    }
  }

  if (manifest.createdEnrollmentIds.length > 0) {
    await assertDeleteOk(
      'enrollment_events',
      supabase.from('enrollment_events').delete().in('enrollment_id', manifest.createdEnrollmentIds)
    );
    await assertDeleteOk(
      'enrollments',
      supabase.from('enrollments').delete().in('id', manifest.createdEnrollmentIds)
    );
  }
  if (manifest.createdTimetableSlotIds.length > 0) {
    await assertDeleteOk(
      'timetable_slots',
      supabase.from('timetable_slots').delete().in('id', manifest.createdTimetableSlotIds)
    );
  }
  if (manifest.createdParentLinkIds.length > 0) {
    await assertDeleteOk(
      'parent_student_links',
      supabase.from('parent_student_links').delete().in('id', manifest.createdParentLinkIds)
    );
  }
  if (manifest.createdClassIds.length > 0) {
    await assertDeleteOk(
      'classes',
      supabase.from('classes').delete().in('id', manifest.createdClassIds)
    );
  }

  const allProfileIds = [
    ...manifest.createdStudentProfileIds,
    ...manifest.createdParentProfileIds,
    ...manifest.createdTeacherProfileIds,
  ];
  const allAuthUserIds = [
    ...manifest.createdStudentAuthUserIds,
    ...manifest.createdParentAuthUserIds,
    ...manifest.createdTeacherAuthUserIds,
  ];

  if (allProfileIds.length > 0) {
    await assertDeleteOk(
      'user_activity_logs',
      supabase.from('user_activity_logs').delete().in('user_id', allProfileIds)
    );
    await assertDeleteOk('profiles', supabase.from('profiles').delete().in('id', allProfileIds));
  }

  for (const uid of allAuthUserIds) {
    await supabase.auth.admin.deleteUser(uid);
  }
}

/**
 * Roll back all entities newly created by a Tong_Hop import batch in reverse foreign-key order.
 */
export async function rollbackTongHopBatch(
  supabase: SupabaseClient,
  batchId: string,
  actorId: string
): Promise<{ batchId: string; manifest: TongHopBatchManifest }> {
  const { data: batch, error } = await supabase
    .from('import_logs')
    .select('id, status, error_summary, import_type')
    .eq('id', batchId)
    .eq('import_type', 'tong_hop_catalog')
    .maybeSingle();

  if (error || !batch) {
    throw new Error('Không tìm thấy batch import Tong_Hop');
  }
  if (batch.status === 'cancelled') {
    throw new Error('Batch này đã được rollback trước đó');
  }

  let manifest: TongHopBatchManifest | null = null;
  if (batch.error_summary) {
    try {
      const parsed = JSON.parse(batch.error_summary);
      if (parsed && parsed.version === 1) manifest = parsed;
    } catch {
      // fall through to import_errors lookup
    }
  }
  if (!manifest) {
    const { data: errRow } = await supabase
      .from('import_errors')
      .select('row_data')
      .eq('import_log_id', batchId)
      .eq('error_type', 'batch_manifest')
      .maybeSingle();
    if (errRow?.row_data) {
      manifest = errRow.row_data as TongHopBatchManifest;
    }
  }

  if (!manifest) {
    throw new Error('Không tìm thấy manifest để rollback batch này');
  }

  // Prevent rollback if newly created classes/invoices already have non-batch activity
  const createdInvoiceSet = new Set(manifest.createdInvoiceIds || []);
  if (createdInvoiceSet.size > 0) {
    const { data: allocCheck } = await supabase
      .from('payment_allocations')
      .select('id')
      .in('invoice_id', Array.from(createdInvoiceSet))
      .limit(1);
    if (allocCheck && allocCheck.length > 0) {
      throw new Error(
        'Không thể rollback tự động vì hóa đơn trong batch đã phát sinh phân bổ thanh toán.'
      );
    }
  }

  if (manifest.createdClassIds.length > 0) {
    const [invCheck, attCheck, gradeCheck] = await Promise.all([
      supabase.from('invoices').select('id').in('class_id', manifest.createdClassIds),
      supabase.from('attendance').select('id').in('class_id', manifest.createdClassIds).limit(1),
      supabase.from('grades').select('id').in('class_id', manifest.createdClassIds).limit(1),
    ]);
    const hasNonBatchInvoices = (invCheck.data || []).some((row) => !createdInvoiceSet.has(row.id));
    if (
      hasNonBatchInvoices ||
      (attCheck.data && attCheck.data.length > 0) ||
      (gradeCheck.data && gradeCheck.data.length > 0)
    ) {
      throw new Error(
        'Không thể rollback tự động vì lớp mới tạo đã phát sinh hóa đơn, điểm danh hoặc điểm số.'
      );
    }
  }

  await cleanupManifestEntities(supabase, manifest);

  const updatedManifest: TongHopBatchManifest = {
    ...manifest,
    rolledBackAt: new Date().toISOString(),
    rolledBackBy: actorId,
  };

  await supabase
    .from('import_logs')
    .update({
      status: 'cancelled',
      error_summary: JSON.stringify(updatedManifest),
    })
    .eq('id', batchId);

  return { batchId, manifest: updatedManifest };
}

/**
 * List recent Tong_Hop import batches for traceability and rollback UI.
 */
export async function listTongHopBatches(
  supabase: SupabaseClient,
  limit = 20
): Promise<TongHopBatchSummary[]> {
  const { data, error } = await supabase
    .from('import_logs')
    .select(
      'id, file_name, status, total_rows, success_count, error_count, warning_count, started_at, completed_at, error_summary'
    )
    .eq('import_type', 'tong_hop_catalog')
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Không thể tải danh sách batch import: ${error.message}`);
  }

  return (data || []).map((row) => {
    let manifest: TongHopBatchManifest | null = null;
    if (row.error_summary) {
      try {
        const parsed = JSON.parse(row.error_summary);
        if (parsed && parsed.version === 1) manifest = parsed;
      } catch {
        manifest = null;
      }
    }
    return {
      id: row.id,
      fileName: row.file_name,
      status: row.status,
      totalRows: row.total_rows,
      successCount: row.success_count,
      errorCount: row.error_count,
      warningCount: row.warning_count,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      manifest,
    };
  });
}
