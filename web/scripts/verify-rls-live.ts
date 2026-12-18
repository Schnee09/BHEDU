import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function loadEnvLocal(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1]!;
    let value = m[2]!.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvLocal(path.resolve(process.cwd(), '.env.local'));

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!URL || !ANON_KEY || !SERVICE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY');
}

const serviceClient = createClient(URL, SERVICE_KEY, { auth: { persistSession: false } });

async function impersonateUser(email: string): Promise<SupabaseClient> {
  const { data: linkData, error: linkError } = await serviceClient.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (linkError || !linkData?.properties?.email_otp) {
    throw new Error(`Cannot mint OTP for ${email}: ${linkError?.message}`);
  }

  const client = createClient(URL, ANON_KEY, { auth: { persistSession: false } });
  const { data: sessionData, error: verifyError } = await client.auth.verifyOtp({
    email,
    token: linkData.properties.email_otp,
    type: 'email',
  });
  if (verifyError || !sessionData.session) {
    throw new Error(`Cannot verify OTP for ${email}: ${verifyError?.message}`);
  }
  return client;
}

interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

async function main() {
  const results: CheckResult[] = [];
  const record = (name: string, pass: boolean, detail: string) => {
    results.push({ name, pass, detail });
  };

  // 1. Anon checks
  const anon = createClient(URL, ANON_KEY, { auth: { persistSession: false } });
  for (const table of [
    'profiles',
    'invoices',
    'payments',
    'payment_allocations',
    'student_accounts',
    'grades',
    'attendance',
    'parent_student_links',
    'audit_logs',
    'enrollments',
  ]) {
    const { data, error } = await anon.from(table).select('*').limit(5);
    const blocked = Boolean(error) || (data || []).length === 0;
    record(
      `anon cannot read ${table}`,
      blocked,
      error ? `blocked (${error.code || error.message})` : `rows=${(data || []).length}`
    );
  }

  for (const rpcName of [
    'record_student_payment_atomic',
    'allocate_student_payment_atomic',
    'refund_payment_atomic',
    'enroll_student_atomic',
    'end_enrollment_atomic',
  ]) {
    const { error } = await anon.rpc(rpcName, {});
    record(
      `anon cannot execute ${rpcName}`,
      Boolean(error),
      error ? `blocked (${error.code || error.message})` : 'ALLOWED unexpectedly!'
    );
  }

  // 2. Multi-role live JWT checks (resolved dynamically so script works on both sample and imported datasets)
  const { data: studentProfiles } = await serviceClient
    .from('profiles')
    .select('id, email')
    .eq('role', 'student')
    .not('user_id', 'is', null)
    .not('email', 'is', null)
    .limit(2);
  const { data: approvedLinks } = await serviceClient
    .from('parent_student_links')
    .select('parent_id, student_id')
    .eq('status', 'approved');
  const { data: parentProfiles } = await serviceClient
    .from('profiles')
    .select('id, email')
    .eq('role', 'parent')
    .not('user_id', 'is', null)
    .not('email', 'is', null);
  const { data: classRows } = await serviceClient
    .from('classes')
    .select('id, teacher_id')
    .not('teacher_id', 'is', null);
  const { data: teacherProfiles } = await serviceClient
    .from('profiles')
    .select('id, email')
    .eq('role', 'teacher')
    .not('user_id', 'is', null)
    .not('email', 'is', null);

  const approvedParentIdSet = new Set((approvedLinks || []).map((l) => l.parent_id));
  const linkedPair = (approvedLinks || []).find((link) => {
    const p = (parentProfiles || []).find((x) => x.id === link.parent_id);
    const s = (studentProfiles || []).find((x) => x.id === link.student_id) || link.student_id;
    return Boolean(p?.email && s);
  });
  const unlinkedParent = (parentProfiles || []).find((p) => !approvedParentIdSet.has(p.id));
  const teacherWithClasses = (teacherProfiles || []).filter((t) =>
    (classRows || []).some((c) => c.teacher_id === t.id)
  );

  if (
    !studentProfiles ||
    studentProfiles.length < 2 ||
    !linkedPair ||
    !unlinkedParent?.email ||
    teacherWithClasses.length < 2
  ) {
    throw new Error(
      'Không đủ dữ liệu mẫu có user_id (2 học sinh, 1 phụ huynh đã duyệt + 1 phụ huynh chưa duyệt, 2 giáo viên có lớp) để kiểm thử chéo RLS.'
    );
  }

  const student1Row =
    studentProfiles.find((s) => s.id === linkedPair.student_id) || studentProfiles[0]!;
  const student2Row = studentProfiles.find((s) => s.id !== student1Row.id) || studentProfiles[1]!;
  const student1Id = student1Row.id;
  const student2Id = student2Row.id;
  const parent1Row = (parentProfiles || []).find((p) => p.id === linkedPair.parent_id)!;
  const teacher1Row = teacherWithClasses[0]!;
  const teacher2Row = teacherWithClasses[1]!;
  const classTeacher1Id = (classRows || []).find((c) => c.teacher_id === teacher1Row.id)!.id;
  const classTeacher2Id = (classRows || []).find((c) => c.teacher_id === teacher2Row.id)!.id;

  const [student1, student2, parent1, parent2, teacher1, teacher2] = await Promise.all([
    impersonateUser(student1Row.email!),
    impersonateUser(student2Row.email!),
    impersonateUser(parent1Row.email!),
    impersonateUser(unlinkedParent.email!),
    impersonateUser(teacher1Row.email!),
    impersonateUser(teacher2Row.email!),
  ]);

  // Student 1 cannot read Student 2 data
  for (const [label, table, col] of [
    ['grades', 'grades', 'student_id'],
    ['attendance', 'attendance', 'student_id'],
    ['enrollments', 'enrollments', 'student_id'],
    ['invoices', 'invoices', 'student_id'],
    ['payments', 'payments', 'student_id'],
    ['student_accounts', 'student_accounts', 'student_id'],
  ] as const) {
    const { data, error } = await student1.from(table).select('id').eq(col, student2Id);
    record(
      `student1 cannot read student2 ${label}`,
      Boolean(error) || (data || []).length === 0,
      error ? `error: ${error.message}` : `rows=${(data || []).length}`
    );
  }

  // Student 2 cannot read Student 1 data
  for (const table of ['grades', 'attendance', 'enrollments'] as const) {
    const { data, error } = await student2.from(table).select('id').eq('student_id', student1Id);
    record(
      `student2 cannot read student1 ${table}`,
      Boolean(error) || (data || []).length === 0,
      error ? `error: ${error.message}` : `rows=${(data || []).length}`
    );
  }

  // Student cannot call privileged finance/enrollment RPCs
  for (const rpcName of [
    'record_student_payment_atomic',
    'allocate_student_payment_atomic',
    'refund_payment_atomic',
    'enroll_student_atomic',
  ]) {
    const { error } = await student1.rpc(rpcName, {});
    record(
      `student1 cannot execute ${rpcName}`,
      Boolean(error),
      error ? `blocked (${error.code || error.message})` : 'ALLOWED unexpectedly!'
    );
  }

  // Parent 1 (linked to student1 only) cannot read student2; Parent 2 (0 links) reads 0 students
  for (const table of ['grades', 'attendance', 'enrollments', 'invoices'] as const) {
    const { data: p1Cross, error: p1Err } = await parent1
      .from(table)
      .select('id')
      .eq('student_id', student2Id);
    record(
      `parent1 cannot read unlinked student2 ${table}`,
      Boolean(p1Err) || (p1Cross || []).length === 0,
      p1Err ? `error: ${p1Err.message}` : `rows=${(p1Cross || []).length}`
    );

    const { data: p2Any, error: p2Err } = await parent2.from(table).select('id').limit(5);
    record(
      `parent2 (0 approved links) reads 0 rows in ${table}`,
      Boolean(p2Err) || (p2Any || []).length === 0,
      p2Err ? `error: ${p2Err.message}` : `rows=${(p2Any || []).length}`
    );
  }

  // Parent 1 CAN read linked approved child (student1) via RLS is_parent_of_student, while direct parent_student_links table stays restricted
  const { data: p1ChildProfile, error: p1ChildErr } = await parent1
    .from('profiles')
    .select('id, role')
    .eq('id', student1Id);
  const { data: p1ChildEnrollments } = await parent1
    .from('enrollments')
    .select('id, student_id')
    .eq('student_id', student1Id);
  record(
    'parent1 sees approved linked student1 profile & enrollments',
    !p1ChildErr && (p1ChildProfile || []).length === 1 && (p1ChildEnrollments || []).length > 0,
    `profiles=${(p1ChildProfile || []).length}, enrollments=${(p1ChildEnrollments || []).length}`
  );

  // Student 1 cannot read Student 2 profile
  const { data: s1CrossProfile } = await student1
    .from('profiles')
    .select('id')
    .eq('id', student2Id);
  record(
    'student1 cannot read student2 profile',
    (s1CrossProfile || []).length === 0,
    `rows=${(s1CrossProfile || []).length}`
  );

  // Teacher 1 vs Teacher 2 class isolation
  const { data: t1OtherGrades } = await teacher1
    .from('grades')
    .select('id, class_id')
    .eq('class_id', classTeacher2Id);
  record(
    'teacher1 cannot read teacher2 class grades',
    (t1OtherGrades || []).length === 0,
    `rows=${(t1OtherGrades || []).length}`
  );

  const { data: t1OtherAtt } = await teacher1
    .from('attendance')
    .select('id, class_id')
    .eq('class_id', classTeacher2Id);
  record(
    'teacher1 cannot read teacher2 class attendance',
    (t1OtherAtt || []).length === 0,
    `rows=${(t1OtherAtt || []).length}`
  );

  const { data: t2OtherGrades } = await teacher2
    .from('grades')
    .select('id, class_id')
    .eq('class_id', classTeacher1Id);
  record(
    'teacher2 cannot read teacher1 class grades',
    (t2OtherGrades || []).length === 0,
    `rows=${(t2OtherGrades || []).length}`
  );

  const { data: t1Invoices } = await teacher1.from('invoices').select('id').limit(5);
  record(
    'teacher1 cannot read student invoices',
    (t1Invoices || []).length === 0,
    `rows=${(t1Invoices || []).length}`
  );

  const { data: t1Payments } = await teacher1.from('payments').select('id').limit(5);
  record(
    'teacher1 cannot read student payments',
    (t1Payments || []).length === 0,
    `rows=${(t1Payments || []).length}`
  );

  // Check teacher1 CAN read their own class enrollments/attendance/grades if present
  const { data: t1OwnEnrollments, error: t1OwnErr } = await teacher1
    .from('enrollments')
    .select('id')
    .eq('class_id', classTeacher1Id);
  record(
    'teacher1 can read assigned class enrollments',
    !t1OwnErr && (t1OwnEnrollments || []).length > 0,
    t1OwnErr ? `error: ${t1OwnErr.message}` : `rows=${(t1OwnEnrollments || []).length}`
  );

  // Check teacher1 CANNOT write grade into teacher2's unassigned class
  const { error: t1CrossWriteErr } = await teacher1.from('grades').insert({
    student_id: student1Id,
    class_id: classTeacher2Id,
    subject_id: '00000000-0000-0000-0000-000000000000',
    component_type: 'oral',
    semester: '1',
    score: 9,
  });
  record(
    'teacher1 blocked from inserting grade in teacher2 unassigned class',
    Boolean(t1CrossWriteErr),
    t1CrossWriteErr
      ? `blocked (${t1CrossWriteErr.code || t1CrossWriteErr.message})`
      : 'INSERT ALLOWED!'
  );

  // Summary output
  console.table(results);
  const failed = results.filter((r) => !r.pass);
  console.log(
    `\nTOTAL CHECKS: ${results.length}, PASSED: ${results.length - failed.length}, FAILED: ${failed.length}`
  );
  if (failed.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
