import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { chromium, type BrowserContext } from 'playwright';
import { getCurrentDateOnly } from '../lib/enrollments/effectiveDates';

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

const projectDir = path.resolve(process.cwd());
loadEnvLocal(path.join(projectDir, '.env.local'));

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
  throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY');
}

const PORT = Number.parseInt(process.env.UAT_ACADEMIC_PORT || '3200', 10);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const serviceClient = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

interface UatCheck {
  step: string;
  pass: boolean;
  detail: string;
}

type BrowserCookies = Parameters<BrowserContext['addCookies']>[0];

async function mintBrowserCookiesForEmail(email: string): Promise<BrowserCookies> {
  const { data: linkData, error: linkError } = await serviceClient.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (linkError || !linkData?.properties?.email_otp) {
    throw new Error(`Cannot mint OTP for ${email}: ${linkError?.message}`);
  }

  const captured: Array<{ name: string; value: string; options?: Record<string, unknown> }> = [];
  const ssrClient = createServerClient(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll() {
        return captured.map(({ name, value }) => ({ name, value }));
      },
      setAll(cookiesToSet) {
        for (const c of cookiesToSet) {
          const idx = captured.findIndex((x) => x.name === c.name);
          if (idx >= 0) {
            captured[idx] = c;
          } else {
            captured.push(c);
          }
        }
      },
    },
  });

  const { error: verifyErr } = await ssrClient.auth.verifyOtp({
    email,
    token: linkData.properties.email_otp,
    type: 'email',
  });
  if (verifyErr) {
    throw new Error(`Failed OTP verification for ${email}: ${verifyErr.message}`);
  }

  return captured.map((c) => ({
    name: c.name,
    value: c.value,
    url: BASE_URL,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax' as const,
  }));
}

function cookieHeader(cookies: BrowserCookies): string {
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

async function apiJson(
  cookies: BrowserCookies,
  method: 'GET' | 'POST' | 'PATCH',
  apiPath: string,
  body?: unknown
): Promise<{ status: number; json: Record<string, any> }> {
  const res = await fetch(`${BASE_URL}${apiPath}`, {
    method,
    headers: {
      Cookie: cookieHeader(cookies),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let json: Record<string, any> = {};
  try {
    json = (await res.json()) as Record<string, any>;
  } catch {
    json = {};
  }
  return { status: res.status, json };
}

async function waitUntilServerReady(serverExitRef: { exited: boolean; logs: string[] }) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (serverExitRef.exited) {
      throw new Error(`Next server exited early:\n${serverExitRef.logs.join('')}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Next server did not respond within 90s:\n${serverExitRef.logs.join('')}`);
}

async function createEphemeralAcademicFixtures() {
  const suffix = crypto.randomBytes(4).toString('hex');
  const studentCodeBase = 8000 + (parseInt(suffix.slice(0, 4), 16) % 900);
  const createdAuthIds: string[] = [];
  const createdProfileIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdEnrollmentIds: string[] = [];
  const createdLinkIds: string[] = [];
  const emailPrefix = 'uat.acad.';

  const cleanup = async () => {
    const errors: string[] = [];
    const safeRun = async (
      label: string,
      fn: () => PromiseLike<{ error: { message: string } | null }>
    ) => {
      try {
        const { error } = await fn();
        if (error) errors.push(`${label}: ${error.message}`);
      } catch (err) {
        errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };

    try {
      if (createdProfileIds.length > 0) {
        await safeRun('notifications', () =>
          serviceClient.from('notifications').delete().in('user_id', createdProfileIds)
        );
        await safeRun('student_requests(student_id)', () =>
          serviceClient.from('student_requests').delete().in('student_id', createdProfileIds)
        );
        await safeRun('student_requests(parent_id)', () =>
          serviceClient.from('student_requests').delete().in('parent_id', createdProfileIds)
        );
        await safeRun('grades(student_id)', () =>
          serviceClient.from('grades').delete().in('student_id', createdProfileIds)
        );
        await safeRun('attendance(student_id)', () =>
          serviceClient.from('attendance').delete().in('student_id', createdProfileIds)
        );
      }
      if (createdClassIds.length > 0) {
        await safeRun('student_requests(class_id)', () =>
          serviceClient.from('student_requests').delete().in('class_id', createdClassIds)
        );
        await safeRun('grades(class_id)', () =>
          serviceClient.from('grades').delete().in('class_id', createdClassIds)
        );
        await safeRun('attendance(class_id)', () =>
          serviceClient.from('attendance').delete().in('class_id', createdClassIds)
        );
      }
      if (createdLinkIds.length > 0) {
        await safeRun('parent_student_links', () =>
          serviceClient.from('parent_student_links').delete().in('id', createdLinkIds)
        );
      }
      if (createdEnrollmentIds.length > 0) {
        await safeRun('enrollments', () =>
          serviceClient.from('enrollments').delete().in('id', createdEnrollmentIds)
        );
      }
      if (createdClassIds.length > 0) {
        await safeRun('classes', () =>
          serviceClient.from('classes').delete().in('id', createdClassIds)
        );
      }
      if (createdProfileIds.length > 0) {
        await safeRun('profiles', () =>
          serviceClient.from('profiles').delete().in('id', createdProfileIds)
        );
      }

      for (const authId of createdAuthIds) {
        const { error } = await serviceClient.auth.admin.deleteUser(authId);
        if (error) errors.push(`auth.users(${authId}): ${error.message}`);
      }

      const { data: leftoverProfiles } = await serviceClient
        .from('profiles')
        .select('id, email')
        .like('email', `${emailPrefix}%${suffix}@bhedu-uat.local`);
      if (leftoverProfiles && leftoverProfiles.length > 0) {
        errors.push(`leftover profiles: ${leftoverProfiles.map((p) => p.email).join(', ')}`);
      }
    } catch (err) {
      errors.push(`cleanup fatal: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (errors.length > 0) {
      console.error('[uat-academic-lifecycle] CLEANUP ERRORS:\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('[uat-academic-lifecycle] Cleanup OK: 0 leftover uat.acad.* rows');
    }
  };

  try {
    const { data: ay, error: ayErr } = await serviceClient
      .from('academic_years')
      .select('id, name, is_current')
      .eq('is_current', true)
      .maybeSingle();
    if (ayErr || !ay) throw new Error(`No current academic year found: ${ayErr?.message}`);

    const { data: subj, error: subjErr } = await serviceClient
      .from('subjects')
      .select('id, code, name')
      .not('code', 'is', null)
      .limit(1)
      .maybeSingle();
    if (subjErr || !subj?.id || !subj?.code) {
      throw new Error(`No subject with code found: ${subjErr?.message}`);
    }

    const createProfile = async (
      role: 'teacher' | 'student' | 'parent',
      label: string,
      fullName: string,
      studentCode: string | null = null
    ) => {
      const email = `uat.acad.${label}.${suffix}@bhedu-uat.local`;
      const { data: authRes, error: authErr } = await serviceClient.auth.admin.createUser({
        email,
        password: `${crypto.randomBytes(12).toString('hex')}Aa1!`,
        email_confirm: true,
        user_metadata: { role, full_name: fullName },
      });
      if (authErr || !authRes.user) {
        throw new Error(`Failed to create UAT ${label}: ${authErr?.message}`);
      }
      createdAuthIds.push(authRes.user.id);

      const { data: profile, error: profErr } = await serviceClient
        .from('profiles')
        .upsert(
          {
            user_id: authRes.user.id,
            email,
            full_name: fullName,
            first_name: fullName.split(' ').slice(-1)[0] || fullName,
            last_name: fullName.split(' ').slice(0, -1).join(' ') || 'UAT',
            role,
            status: 'active',
            is_active: true,
            ...(studentCode ? { student_code: studentCode } : {}),
          },
          { onConflict: 'user_id' }
        )
        .select('id, email, full_name, student_code')
        .single();
      if (profErr || !profile) {
        throw new Error(`Failed to upsert profile for ${label}: ${profErr?.message}`);
      }
      createdProfileIds.push(profile.id);
      return {
        authId: authRes.user.id,
        profileId: profile.id as string,
        email: profile.email as string,
        fullName: profile.full_name as string,
        studentCode: profile.student_code as string | null,
      };
    };

    const teacher1 = await createProfile('teacher', 'teacher1', `GV UAT Acad 1 ${suffix}`);
    const teacher2 = await createProfile('teacher', 'teacher2', `GV UAT Acad 2 ${suffix}`);
    const student1 = await createProfile(
      'student',
      'student1',
      `Học sinh UAT Acad 1 ${suffix}`,
      `HS2026${studentCodeBase}`
    );
    const student2 = await createProfile(
      'student',
      'student2',
      `Học sinh UAT Acad 2 ${suffix}`,
      `HS2026${studentCodeBase + 1}`
    );
    const parent1 = await createProfile('parent', 'parent1', `PH UAT Acad 1 ${suffix}`);
    const parent2 = await createProfile('parent', 'parent2', `PH UAT Acad 2 ${suffix}`);

    const createClass = async (name: string, teacherId: string) => {
      const { data: cls, error: clsErr } = await serviceClient
        .from('classes')
        .insert({
          name,
          teacher_id: teacherId,
          academic_year_id: ay.id,
          subject_id: subj.id,
          grade_level: '12',
          capacity: 20,
          max_capacity: 20,
          status: 'active',
        })
        .select('id, name')
        .single();
      if (clsErr || !cls) throw new Error(`Failed UAT class ${name}: ${clsErr?.message}`);
      createdClassIds.push(cls.id);
      return cls as { id: string; name: string };
    };

    const class1 = await createClass(`UAT-ACAD-1-${suffix}`, teacher1.profileId);
    const class2 = await createClass(`UAT-ACAD-2-${suffix}`, teacher2.profileId);

    const enroll = async (studentId: string, classId: string) => {
      const { data: enr, error: enrErr } = await serviceClient
        .from('enrollments')
        .insert({
          student_id: studentId,
          class_id: classId,
          status: 'enrolled',
          enrollment_date: '2026-09-01',
        })
        .select('id')
        .single();
      if (enrErr || !enr) throw new Error(`Failed enrollment: ${enrErr?.message}`);
      createdEnrollmentIds.push(enr.id);
    };

    await enroll(student1.profileId, class1.id);
    await enroll(student2.profileId, class2.id);

    const linkParent = async (parentId: string, studentId: string) => {
      const { data: link, error: linkErr } = await serviceClient
        .from('parent_student_links')
        .insert({
          parent_id: parentId,
          student_id: studentId,
          status: 'approved',
        })
        .select('id')
        .single();
      if (linkErr || !link) throw new Error(`Failed parent link: ${linkErr?.message}`);
      createdLinkIds.push(link.id);
    };

    await linkParent(parent1.profileId, student1.profileId);
    await linkParent(parent2.profileId, student2.profileId);

    return {
      suffix,
      academicYearId: ay.id as string,
      subject: subj as { id: string; code: string; name: string },
      teacher1,
      teacher2,
      student1,
      student2,
      parent1,
      parent2,
      class1,
      class2,
      cleanup,
    };
  } catch (err) {
    await cleanup();
    throw err;
  }
}

async function main() {
  const nextBin = path.join(projectDir, 'node_modules', 'next', 'dist', 'bin', 'next');
  const serverLogs: string[] = [];
  const serverState = { exited: false, logs: serverLogs };

  const useDev = process.argv.includes('--dev');
  const server = spawn(process.execPath, [nextBin, useDev ? 'dev' : 'start', '-p', String(PORT)], {
    cwd: projectDir,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [server.stdout, server.stderr]) {
    stream.on('data', (chunk) => {
      serverLogs.push(chunk.toString());
      if (serverLogs.length > 150) serverLogs.shift();
    });
  }
  server.on('exit', () => {
    serverState.exited = true;
  });

  const checks: UatCheck[] = [];
  const record = (step: string, pass: boolean, detail: string) => {
    checks.push({ step, pass, detail });
    console.log(`[ACAD-UAT] ${pass ? 'PASS' : 'FAIL'} ${step} (${detail})`);
  };
  const isOk = (status: number) => status === 200 || status === 201;

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  let fixtures: Awaited<ReturnType<typeof createEphemeralAcademicFixtures>> | null = null;

  try {
    await waitUntilServerReady(serverState);
    fixtures = await createEphemeralAcademicFixtures();

    const { subject, teacher1, teacher2, student1, student2, parent1, parent2, class1 } = fixtures;
    const today = getCurrentDateOnly();

    const [
      teacher1Cookies,
      teacher2Cookies,
      student1Cookies,
      student2Cookies,
      parent1Cookies,
      parent2Cookies,
    ] = await Promise.all([
      mintBrowserCookiesForEmail(teacher1.email),
      mintBrowserCookiesForEmail(teacher2.email),
      mintBrowserCookiesForEmail(student1.email),
      mintBrowserCookiesForEmail(student2.email),
      mintBrowserCookiesForEmail(parent1.email),
      mintBrowserCookiesForEmail(parent2.email),
    ]);

    // 1. Attendance marking & scoping
    const att1a = await apiJson(teacher1Cookies, 'POST', '/api/attendance/bulk', {
      class_id: class1.id,
      date: today,
      records: [
        {
          student_id: student1.profileId,
          status: 'present',
          notes: 'UAT có mặt đúng giờ',
        },
      ],
    });
    record(
      '1a. GV1 điểm danh student1 có mặt ở lớp 1',
      isOk(att1a.status),
      `status=${att1a.status}, date=${today}`
    );

    const att1b = await apiJson(teacher2Cookies, 'POST', '/api/attendance/bulk', {
      class_id: class1.id,
      date: today,
      records: [{ student_id: student1.profileId, status: 'absent' }],
    });
    record(
      '1b. Chặn GV2 điểm danh lớp 1 của GV1 (403)',
      att1b.status === 403,
      `status=${att1b.status}`
    );

    const att1c = await apiJson(teacher1Cookies, 'POST', '/api/attendance/bulk', {
      class_id: class1.id,
      date: today,
      records: [{ student_id: student2.profileId, status: 'present' }],
    });
    record(
      '1c. Chặn điểm danh học sinh ngoài lớp không có lý do ngoại lệ (400)',
      att1c.status === 400,
      `status=${att1c.status}, msg=${att1c.json?.error || ''}`
    );

    const att1d = await apiJson(
      student1Cookies,
      'GET',
      `/api/student/attendance?startDate=${today}&endDate=${today}`
    );
    const att1dRows = (
      Array.isArray(att1d.json?.data) ? att1d.json.data : att1d.json?.data?.data || []
    ) as Array<Record<string, any>>;
    record(
      '1d. Học sinh 1 thấy bản ghi điểm danh present hôm nay, không lẫn HS2',
      att1d.status === 200 &&
        att1dRows.some((r) => r.class_id === class1.id && r.status === 'present') &&
        att1dRows.every((r) => r.student_id === student1.profileId),
      `status=${att1d.status}, rows=${att1dRows.length}`
    );

    const att1e = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student1.profileId}/attendance-today`
    );
    const att1eRecords = (att1e.json?.data?.records || []) as Array<Record<string, any>>;
    record(
      '1e. Phụ huynh 1 thấy trạng thái điểm danh hôm nay của con (present, đúng lớp 1)',
      att1e.status === 200 &&
        att1e.json?.data?.marked === true &&
        att1e.json?.data?.status === 'present' &&
        att1eRecords.some((r) => r.className === class1.name),
      `status=${att1e.status}, marked=${att1e.json?.data?.marked}, attStatus=${att1e.json?.data?.status}`
    );

    const att1f = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student2.profileId}/attendance-today`
    );
    record(
      '1f. Chặn phụ huynh 1 xem điểm danh của HS2 không liên kết (403)',
      att1f.status === 403,
      `status=${att1f.status}`
    );

    // 2. Grades entry & scoping
    const grade2a = await apiJson(teacher1Cookies, 'POST', '/api/grades/vietnamese-entry', {
      class_id: class1.id,
      subject_code: subject.code,
      semester: '1',
      students: [
        {
          student_id: student1.profileId,
          grades: { midterm: 8.5, final: 9.5 },
        },
      ],
    });
    record(
      '2a. GV1 nhập điểm giữa kỳ 8.5 & cuối kỳ 9.5 cho student1',
      grade2a.status === 200 && Number(grade2a.json?.data?.count ?? grade2a.json?.count) >= 2,
      `status=${grade2a.status}, count=${grade2a.json?.data?.count ?? grade2a.json?.count}, subj=${subject.code}`
    );

    const grade2b = await apiJson(teacher2Cookies, 'POST', '/api/grades/vietnamese-entry', {
      class_id: class1.id,
      subject_code: subject.code,
      semester: '1',
      students: [
        {
          student_id: student1.profileId,
          grades: { midterm: 2, final: 2 },
        },
      ],
    });
    record(
      '2b. Chặn GV2 nhập điểm lớp 1 của GV1 (403)',
      grade2b.status === 403,
      `status=${grade2b.status}`
    );

    const grade2c = await apiJson(teacher1Cookies, 'POST', '/api/grades/vietnamese-entry', {
      class_id: class1.id,
      subject_code: subject.code,
      semester: '1',
      students: [
        {
          student_id: student2.profileId,
          grades: { midterm: 7, final: 8 },
        },
      ],
    });
    record(
      '2c. Chặn nhập điểm cho học sinh ngoài lớp (400)',
      grade2c.status === 400,
      `status=${grade2c.status}, msg=${grade2c.json?.error || ''}`
    );

    const grade2d = await apiJson(student1Cookies, 'GET', '/api/student/grades');
    const grade2dRows = (grade2d.json?.data || []) as Array<Record<string, any>>;
    const hasMid = grade2dRows.some(
      (r) => r.component_type === 'midterm' && Number(r.score) === 8.5
    );
    const hasFin = grade2dRows.some((r) => r.component_type === 'final' && Number(r.score) === 9.5);
    record(
      '2d. Học sinh 1 thấy đủ điểm 8.5 (midterm) và 9.5 (final), không lẫn HS2',
      grade2d.status === 200 &&
        hasMid &&
        hasFin &&
        grade2dRows.every((r) => r.student_id === student1.profileId),
      `status=${grade2d.status}, rows=${grade2dRows.length}, mid=${hasMid}, fin=${hasFin}`
    );

    const grade2e = await apiJson(student2Cookies, 'GET', '/api/student/grades');
    const grade2eRows = (grade2e.json?.data || []) as Array<Record<string, any>>;
    record(
      '2e. Học sinh 2 không thấy điểm của học sinh 1',
      grade2e.status === 200 && grade2eRows.every((r) => r.student_id !== student1.profileId),
      `status=${grade2e.status}, rows=${grade2eRows.length}`
    );

    const grade2fRecent = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student1.profileId}/grades-recent`
    );
    const grade2fRows = (grade2fRecent.json?.data || []) as Array<Record<string, any>>;
    const grade2fSummary = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student1.profileId}/summary`
    );
    record(
      '2f. Phụ huynh 1 thấy điểm gần đây (8.5, 9.5) và tổng quan của con',
      grade2fRecent.status === 200 &&
        grade2fRows.some((r) => Number(r.score) === 8.5) &&
        grade2fRows.some((r) => Number(r.score) === 9.5) &&
        grade2fSummary.status === 200,
      `recentStatus=${grade2fRecent.status}, rows=${grade2fRows.length}, summaryStatus=${grade2fSummary.status}`
    );

    const grade2gRecent = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student2.profileId}/grades-recent`
    );
    const grade2gSummary = await apiJson(
      parent1Cookies,
      'GET',
      `/api/parent/child/${student2.profileId}/summary`
    );
    record(
      '2g. Chặn phụ huynh 1 xem điểm & tổng quan của HS2 không liên kết (403)',
      grade2gRecent.status === 403 && grade2gSummary.status === 403,
      `recent=${grade2gRecent.status}, summary=${grade2gSummary.status}`
    );

    // 3. Student requests lifecycle & scoping
    const reasonText = 'UAT xin nghỉ phép có lý do';
    const req3a = await apiJson(student1Cookies, 'POST', '/api/requests', {
      student_id: student1.profileId,
      class_id: class1.id,
      request_type: 'leave_absence',
      request_date: today,
      reason: reasonText,
    });
    const reqId = req3a.json?.data?.id as string | undefined;
    record(
      '3a. Học sinh 1 gửi đơn xin nghỉ phép',
      isOk(req3a.status) && Boolean(reqId),
      `status=${req3a.status}, reqId=${reqId || 'none'}`
    );
    assert(reqId, 'Missing created student request ID');

    const req3bStu2 = await apiJson(student2Cookies, 'GET', '/api/requests');
    const req3bPar2 = await apiJson(parent2Cookies, 'GET', '/api/requests');
    const stu2Rows = (req3bStu2.json?.data || []) as Array<Record<string, any>>;
    const par2Rows = (req3bPar2.json?.data || []) as Array<Record<string, any>>;
    record(
      '3b. HS2 và PH2 không thấy đơn của HS1',
      req3bStu2.status === 200 &&
        req3bPar2.status === 200 &&
        stu2Rows.every((r) => r.id !== reqId) &&
        par2Rows.every((r) => r.id !== reqId),
      `stu2Rows=${stu2Rows.length}, par2Rows=${par2Rows.length}`
    );

    const req3c = await apiJson(teacher2Cookies, 'PATCH', `/api/requests/${reqId}`, {
      status: 'approved',
      reviewer_note: 'GV2 duyệt trái phép',
    });
    record(
      '3c. Chặn GV2 duyệt đơn lớp 1 của GV1 (403)',
      req3c.status === 403,
      `status=${req3c.status}`
    );

    const req3d = await apiJson(teacher1Cookies, 'PATCH', `/api/requests/${reqId}`, {
      status: 'approved',
      reviewer_note: 'UAT duyệt nghỉ phép',
    });
    record(
      '3d. GV1 duyệt đơn của lớp mình thành công (approved)',
      req3d.status === 200 && req3d.json?.data?.status === 'approved',
      `status=${req3d.status}, reqStatus=${req3d.json?.data?.status}`
    );

    const req3eStu1 = await apiJson(student1Cookies, 'GET', '/api/requests');
    const req3ePar1 = await apiJson(parent1Cookies, 'GET', '/api/requests');
    const stu1Match = ((req3eStu1.json?.data || []) as Array<Record<string, any>>).find(
      (r) => r.id === reqId
    );
    const par1Match = ((req3ePar1.json?.data || []) as Array<Record<string, any>>).find(
      (r) => r.id === reqId
    );
    record(
      '3e. HS1 và PH1 đều thấy đơn đã được duyệt (approved)',
      stu1Match?.status === 'approved' && par1Match?.status === 'approved',
      `stu1=${stu1Match?.status}, par1=${par1Match?.status}`
    );

    // 4. Playwright UI verification (after live writes)
    browser = await chromium.launch({ headless: true });

    const checkPage = async (
      stepName: string,
      cookies: BrowserCookies,
      routePath: string,
      expectAny: string[],
      forbidAll: string[]
    ) => {
      const ctx = await browser!.newContext();
      await ctx.addCookies(cookies);
      const page = await ctx.newPage();
      await page.setViewportSize({ width: 1440, height: 900 });
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      const api500s: string[] = [];
      const apiErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('response', (res) => {
        if (res.url().startsWith(BASE_URL) && res.status() >= 400) {
          apiErrors.push(`${res.status()} ${new URL(res.url()).pathname}`);
        }
        if (res.url().startsWith(BASE_URL) && res.status() >= 500) {
          api500s.push(`${res.status()} ${new URL(res.url()).pathname}`);
        }
      });

      try {
        await page.goto(`${BASE_URL}${routePath}`, {
          waitUntil: 'domcontentloaded',
          timeout: 35_000,
        });
        await page
          .waitForFunction(
            (targets: string[]) => {
              const text = (document.body.innerText || '').toLowerCase();
              return targets.some((t) => text.includes(t.toLowerCase()));
            },
            expectAny,
            { timeout: 12_000 }
          )
          .catch(() => {});

        const body = await page.locator('body').innerText();
        const foundExpected = expectAny.some((t) => body.toLowerCase().includes(t.toLowerCase()));
        const leaked = forbidAll.filter((t) => body.toLowerCase().includes(t.toLowerCase()));
        if (!foundExpected) {
          console.log(
            `[ACAD-UAT][DEBUG] url=${page.url()} apiErrors=[${apiErrors.join(', ')}] consoleErrors=${JSON.stringify(consoleErrors.slice(0, 5))}`
          );
        }
        record(
          stepName,
          foundExpected && leaked.length === 0 && pageErrors.length === 0 && api500s.length === 0,
          `found=${foundExpected}, leaked=${leaked.length}, pageErrors=${pageErrors.length}, 5xx=${api500s.length}`
        );
      } finally {
        await ctx.close();
      }
    };

    await checkPage(
      '4a. UI Phụ huynh 1 thấy đúng con mình, không rò rỉ HS2',
      parent1Cookies,
      '/dashboard/parent',
      [student1.fullName],
      [student2.fullName]
    );
    await checkPage(
      '4b. UI Học sinh 1 xem bảng điểm cá nhân (/dashboard/students/[id]/transcript) thấy 8.5 / 9.5',
      student1Cookies,
      `/dashboard/students/${student1.profileId}/transcript`,
      ['8.5', '9.5'],
      [student2.fullName]
    );
    await checkPage(
      '4c. UI Phụ huynh 1 xem bảng điểm con (/dashboard/students/[id]/transcript) thấy 8.5 / 9.5',
      parent1Cookies,
      `/dashboard/students/${student1.profileId}/transcript`,
      ['8.5', '9.5'],
      [student2.fullName]
    );
    await checkPage(
      '4d. UI Học sinh 1 thấy đơn xin nghỉ đã gửi',
      student1Cookies,
      '/dashboard/requests',
      [reasonText],
      [student2.fullName]
    );

    console.table(checks);
    const failed = checks.filter((c) => !c.pass);
    console.log(
      `\nACADEMIC WRITE UAT TOTAL: ${checks.length}, PASSED: ${checks.length - failed.length}, FAILED: ${failed.length}`
    );
    assert.equal(failed.length, 0, `${failed.length} Academic UAT check(s) failed`);
  } finally {
    if (browser) await browser.close();
    if (fixtures) await fixtures.cleanup();
    if (server.exitCode === null) {
      server.kill('SIGTERM');
      await Promise.race([
        new Promise((r) => server.once('exit', r)),
        new Promise((r) => setTimeout(r, 5_000)),
      ]);
      if (server.exitCode === null) server.kill('SIGKILL');
    }
  }
}

main().catch((err) => {
  console.error('[uat-academic-lifecycle]', err);
  process.exit(1);
});
