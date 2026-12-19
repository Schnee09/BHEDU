import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { chromium, type BrowserContext } from 'playwright';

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

const PORT = Number.parseInt(process.env.UAT_FINANCE_PORT || '3199', 10);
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
  method: 'GET' | 'POST',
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

async function createEphemeralFinanceFixtures() {
  const suffix = crypto.randomBytes(4).toString('hex');
  const studentCodeBase = 9000 + (parseInt(suffix.slice(0, 4), 16) % 900);
  const createdAuthIds: string[] = [];
  const createdProfileIds: string[] = [];
  const createdClassIds: string[] = [];
  const createdEnrollmentIds: string[] = [];
  let createdPaymentMethodId: string | null = null;
  const emailPrefix = `uat.fin.`;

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
      if (createdProfileIds.length > 0 || createdClassIds.length > 0) {
        const invoiceIds = new Set<string>();
        const paymentIds = new Set<string>();

        if (createdProfileIds.length > 0) {
          const { data: invByStudent } = await serviceClient
            .from('invoices')
            .select('id')
            .in('student_id', createdProfileIds);
          (invByStudent || []).forEach((r) => invoiceIds.add(r.id as string));

          const { data: payByStudent } = await serviceClient
            .from('payments')
            .select('id')
            .in('student_id', createdProfileIds);
          (payByStudent || []).forEach((r) => paymentIds.add(r.id as string));
        }
        if (createdClassIds.length > 0) {
          const { data: invByClass } = await serviceClient
            .from('invoices')
            .select('id')
            .in('class_id', createdClassIds);
          (invByClass || []).forEach((r) => invoiceIds.add(r.id as string));
        }

        const invList = [...invoiceIds];
        const payList = [...paymentIds];
        const refundIds = new Set<string>();

        if (payList.length > 0) {
          const { data: refs } = await serviceClient
            .from('payment_refunds')
            .select('id')
            .in('payment_id', payList);
          (refs || []).forEach((r) => refundIds.add(r.id as string));
        }
        if (invList.length > 0) {
          const { data: refsByInv } = await serviceClient
            .from('payment_refunds')
            .select('id')
            .in('invoice_id', invList);
          (refsByInv || []).forEach((r) => refundIds.add(r.id as string));
        }

        const refundList = [...refundIds];
        if (refundList.length > 0) {
          await safeRun('payment_refund_allocations(refund_id)', () =>
            serviceClient.from('payment_refund_allocations').delete().in('refund_id', refundList)
          );
        }
        if (invList.length > 0) {
          await safeRun('payment_refund_allocations(invoice_id)', () =>
            serviceClient.from('payment_refund_allocations').delete().in('invoice_id', invList)
          );
        }
        if (refundList.length > 0) {
          await safeRun('payment_refunds', () =>
            serviceClient.from('payment_refunds').delete().in('id', refundList)
          );
        }
        if (payList.length > 0) {
          await safeRun('payment_allocations(payment_id)', () =>
            serviceClient.from('payment_allocations').delete().in('payment_id', payList)
          );
        }
        if (invList.length > 0) {
          await safeRun('payment_allocations(invoice_id)', () =>
            serviceClient.from('payment_allocations').delete().in('invoice_id', invList)
          );
        }
        if (payList.length > 0) {
          await safeRun('payments', () =>
            serviceClient.from('payments').delete().in('id', payList)
          );
        }
        if (invList.length > 0) {
          await safeRun('invoice_items', () =>
            serviceClient.from('invoice_items').delete().in('invoice_id', invList)
          );
          await safeRun('invoices', () =>
            serviceClient.from('invoices').delete().in('id', invList)
          );
        }
        if (createdProfileIds.length > 0) {
          await safeRun('student_tuition_discounts(student_id)', () =>
            serviceClient
              .from('student_tuition_discounts')
              .delete()
              .in('student_id', createdProfileIds)
          );
          await safeRun('student_accounts', () =>
            serviceClient.from('student_accounts').delete().in('student_id', createdProfileIds)
          );
        }
        if (createdClassIds.length > 0) {
          await safeRun('student_tuition_discounts(class_id)', () =>
            serviceClient.from('student_tuition_discounts').delete().in('class_id', createdClassIds)
          );
          await safeRun('class_tuition_rates', () =>
            serviceClient.from('class_tuition_rates').delete().in('class_id', createdClassIds)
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
      }

      if (createdPaymentMethodId) {
        await safeRun('payment_methods', () =>
          serviceClient.from('payment_methods').delete().eq('id', createdPaymentMethodId!)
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
      console.error('[uat-finance-lifecycle] CLEANUP ERRORS:\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('[uat-finance-lifecycle] Cleanup OK: 0 leftover uat.fin.* rows');
    }
  };

  try {
    const { data: ay, error: ayErr } = await serviceClient
      .from('academic_years')
      .select('id, name, start_date, end_date, is_current')
      .eq('is_current', true)
      .maybeSingle();
    if (ayErr || !ay) throw new Error(`No current academic year found: ${ayErr?.message}`);

    let paymentMethodId: string;
    const { data: pm, error: pmErr } = await serviceClient
      .from('payment_methods')
      .select('id, name, type')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (pmErr) throw new Error(`Failed querying payment_methods: ${pmErr.message}`);
    if (pm?.id) {
      paymentMethodId = pm.id as string;
    } else {
      console.warn(
        '[WARN] Production payment_methods table is empty; creating ephemeral UAT payment method'
      );
      const { data: tempPm, error: tempPmErr } = await serviceClient
        .from('payment_methods')
        .insert({
          name: `UAT Tiền mặt ${suffix}`,
          type: 'cash',
          is_active: true,
        })
        .select('id')
        .single();
      if (tempPmErr || !tempPm?.id) {
        throw new Error(`Failed creating ephemeral payment method: ${tempPmErr?.message}`);
      }
      createdPaymentMethodId = tempPm.id as string;
      paymentMethodId = tempPm.id as string;
    }

    const createProfile = async (
      role: 'teacher' | 'student',
      label: string,
      fullName: string,
      studentCode: string | null = null
    ) => {
      const email = `uat.fin.${label}.${suffix}@bhedu-uat.local`;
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

    const teacher = await createProfile('teacher', 'teacher', `GV UAT Fin ${suffix}`);
    const studentA = await createProfile(
      'student',
      'studentA',
      `Học sinh UAT Fin A ${suffix}`,
      `HS2026${studentCodeBase}`
    );
    const studentB = await createProfile(
      'student',
      'studentB',
      `Học sinh UAT Fin B ${suffix}`,
      `HS2026${studentCodeBase + 1}`
    );

    const { data: subj } = await serviceClient.from('subjects').select('id').limit(1).maybeSingle();

    const createClass = async (name: string) => {
      const { data: cls, error: clsErr } = await serviceClient
        .from('classes')
        .insert({
          name,
          teacher_id: teacher.profileId,
          academic_year_id: ay.id,
          subject_id: subj?.id || null,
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

    const classA = await createClass(`UAT-FIN-A-${suffix}`);
    const classB = await createClass(`UAT-FIN-B-${suffix}`);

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

    await enroll(studentA.profileId, classA.id);
    await enroll(studentA.profileId, classB.id);
    await enroll(studentB.profileId, classB.id);

    return {
      suffix,
      academicYearId: ay.id as string,
      paymentMethodId,
      teacher,
      studentA,
      studentB,
      classA,
      classB,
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
    console.log(`[FIN-UAT] ${pass ? 'PASS' : 'FAIL'} ${step} (${detail})`);
  };

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  let fixtures: Awaited<ReturnType<typeof createEphemeralFinanceFixtures>> | null = null;

  try {
    await waitUntilServerReady(serverState);
    fixtures = await createEphemeralFinanceFixtures();

    const adminCookies = await mintBrowserCookiesForEmail('admin@bhedu.vn');
    const staffCookies = await mintBrowserCookiesForEmail('staff@bhedu.vn');
    const { suffix, academicYearId, paymentMethodId, studentA, studentB, classA, classB } =
      fixtures;

    // 1. Tuition rates & discount (admin)
    const rateARes = await apiJson(adminCookies, 'POST', '/api/admin/finance/tuition-rates', {
      class_id: classA.id,
      academic_year_id: academicYearId,
      monthly_amount: 1_000_000,
      effective_from: '2026-09-01',
    });
    const rateBRes = await apiJson(adminCookies, 'POST', '/api/admin/finance/tuition-rates', {
      class_id: classB.id,
      academic_year_id: academicYearId,
      monthly_amount: 800_000,
      effective_from: '2026-09-01',
    });
    const isCreatedOk = (status: number) => status === 200 || status === 201;

    record(
      '1a. Cấu hình học phí lớp A & B (admin)',
      isCreatedOk(rateARes.status) && isCreatedOk(rateBRes.status),
      `A=${rateARes.status}, B=${rateBRes.status}`
    );

    const discRes = await apiJson(adminCookies, 'POST', '/api/admin/finance/discounts', {
      student_id: studentA.profileId,
      class_id: classA.id,
      academic_year_id: academicYearId,
      discount_type: 'percentage',
      discount_value: 10,
      effective_from: '2026-09-01',
      reason: 'UAT giảm 10% học phí',
    });
    record(
      '1b. Áp dụng giảm giá 10% cho studentA ở lớp A (admin)',
      isCreatedOk(discRes.status),
      `status=${discRes.status}`
    );

    // 2. Bulk monthly invoices & scoping (admin)
    const bulkARes = await apiJson(adminCookies, 'POST', '/api/admin/finance/invoices/bulk', {
      class_id: classA.id,
      academic_year_id: academicYearId,
      month: '2026-10-01',
      due_date: '2026-10-15',
    });
    const bulkBRes = await apiJson(adminCookies, 'POST', '/api/admin/finance/invoices/bulk', {
      class_id: classB.id,
      academic_year_id: academicYearId,
      month: '2026-10-01',
      due_date: '2026-10-15',
    });
    record(
      '2a. Tạo hóa đơn tháng hàng loạt cho lớp A & B (admin)',
      isCreatedOk(bulkARes.status) &&
        bulkARes.json?.data?.generatedCount === 1 &&
        isCreatedOk(bulkBRes.status) &&
        bulkBRes.json?.data?.generatedCount === 2,
      `A=(${bulkARes.status}, count=${bulkARes.json?.data?.generatedCount}), B=(${bulkBRes.status}, count=${bulkBRes.json?.data?.generatedCount})`
    );

    const invListA = await apiJson(
      adminCookies,
      'GET',
      `/api/admin/finance/invoices?class_id=${classA.id}&month=2026-10`
    );
    const invListB = await apiJson(
      adminCookies,
      'GET',
      `/api/admin/finance/invoices?class_id=${classB.id}&month=2026-10`
    );
    const rowsA = (invListA.json?.data || []) as Array<Record<string, any>>;
    const rowsB = (invListB.json?.data || []) as Array<Record<string, any>>;
    const invA1 = rowsA.find((r) => r.student_id === studentA.profileId);
    const invA2 = rowsB.find((r) => r.student_id === studentA.profileId);
    const invB = rowsB.find((r) => r.student_id === studentB.profileId);

    record(
      '2b. Áp đúng giảm giá 10% (invA1=900k) & nguyên giá (invA2=800k, invB=800k)',
      Number(invA1?.total_amount) === 900_000 &&
        Number(invA2?.total_amount) === 800_000 &&
        Number(invB?.total_amount) === 800_000,
      `invA1=${invA1?.total_amount}, invA2=${invA2?.total_amount}, invB=${invB?.total_amount}`
    );

    record(
      '2c. Lọc hóa đơn theo class_id & month không lẫn lớp khi HS học 2 lớp',
      invListA.status === 200 &&
        rowsA.length === 1 &&
        rowsA[0]?.id === invA1?.id &&
        invListB.status === 200 &&
        rowsB.length === 2 &&
        rowsB.every((r) => r.id !== invA1?.id),
      `rowsA=${rowsA.length}, rowsB=${rowsB.length}`
    );

    const injRes = await apiJson(
      adminCookies,
      'GET',
      `/api/admin/finance/invoices?search=${encodeURIComponent('uat,id.neq.null')}`
    );
    const injRows = (injRes.json?.data || []) as Array<Record<string, any>>;
    record(
      '2d. Chống filter injection trong tham số search (.or)',
      injRes.status === 200 && injRows.length === 0,
      `status=${injRes.status}, rows=${injRows.length}`
    );

    assert(invA1?.id && invA2?.id && invB?.id, 'Missing generated invoice IDs');

    // 3. Multi-invoice payment, idempotency, overpay, cross-student, over-allocation (staff)
    const pay1Key = `uat-pay1-${suffix}`;
    const pay1Payload = {
      student_id: studentA.profileId,
      payment_method_id: paymentMethodId,
      amount: 1_200_000,
      payment_date: '2026-10-05',
      notes: 'UAT thu gộp 2 lớp',
      idempotency_key: pay1Key,
      allocations: [
        { invoice_id: invA1.id, amount: 900_000 },
        { invoice_id: invA2.id, amount: 300_000 },
      ],
    };
    const pay1Res = await apiJson(staffCookies, 'POST', '/api/admin/finance/payments', pay1Payload);
    const pay1Id = pay1Res.json?.data?.id as string | undefined;

    const { data: dbInvA1AfterPay } = await serviceClient
      .from('invoices')
      .select('status, paid_amount')
      .eq('id', invA1.id)
      .single();
    const { data: dbInvA2AfterPay } = await serviceClient
      .from('invoices')
      .select('status, paid_amount')
      .eq('id', invA2.id)
      .single();

    record(
      '3a. Thu tiền phân bổ 2 hóa đơn (invA1 paid 900k, invA2 partial 300k)',
      isCreatedOk(pay1Res.status) &&
        Boolean(pay1Id) &&
        dbInvA1AfterPay?.status === 'paid' &&
        Number(dbInvA1AfterPay?.paid_amount) === 900_000 &&
        dbInvA2AfterPay?.status === 'partial' &&
        Number(dbInvA2AfterPay?.paid_amount) === 300_000,
      `status=${pay1Res.status}, invA1=(${dbInvA1AfterPay?.status},${dbInvA1AfterPay?.paid_amount}), invA2=(${dbInvA2AfterPay?.status},${dbInvA2AfterPay?.paid_amount})`
    );

    const pay1DupRes = await apiJson(
      staffCookies,
      'POST',
      '/api/admin/finance/payments',
      pay1Payload
    );
    const { data: dbInvA2AfterDup } = await serviceClient
      .from('invoices')
      .select('paid_amount')
      .eq('id', invA2.id)
      .single();
    record(
      '3b. Chống gửi lặp thanh toán bằng idempotency_key',
      pay1DupRes.status >= 200 &&
        pay1DupRes.status < 300 &&
        pay1DupRes.json?.data?.id === pay1Id &&
        Number(dbInvA2AfterDup?.paid_amount) === 300_000,
      `status=${pay1DupRes.status}, sameId=${pay1DupRes.json?.data?.id === pay1Id}, invA2Paid=${dbInvA2AfterDup?.paid_amount}`
    );

    const overpayRes = await apiJson(
      staffCookies,
      'POST',
      `/api/admin/finance/invoices/${invA2.id}/pay`,
      {
        payment_method_id: paymentMethodId,
        amount: 600_000,
        payment_date: '2026-10-06',
        notes: 'UAT test overpay',
      }
    );
    record(
      '3c. Chặn thanh toán vượt công nợ còn lại của invA2 (600k > 500k)',
      overpayRes.status >= 400 && overpayRes.status < 500,
      `status=${overpayRes.status}, msg=${overpayRes.json?.error || overpayRes.json?.message || ''}`
    );

    const pay2Res = await apiJson(staffCookies, 'POST', '/api/admin/finance/payments', {
      student_id: studentA.profileId,
      payment_method_id: paymentMethodId,
      amount: 100_000,
      payment_date: '2026-10-06',
      notes: 'UAT tiền tạm giữ chưa phân bổ',
      idempotency_key: `uat-pay2-${suffix}`,
      allocations: [],
    });
    const pay2Id = pay2Res.json?.data?.id as string | undefined;
    record(
      '3d. Nhận khoản thu chưa phân bổ pay2=100k (staff)',
      isCreatedOk(pay2Res.status) && Boolean(pay2Id),
      `status=${pay2Res.status}`
    );
    assert(pay1Id && pay2Id, 'Missing payment IDs');

    const crossStudentRes = await apiJson(
      staffCookies,
      'POST',
      `/api/admin/finance/payments/${pay2Id}/allocations`,
      {
        allocations: [{ invoice_id: invB.id, amount: 100_000 }],
      }
    );
    record(
      '3e. Chặn phân bổ chéo sang hóa đơn của học sinh khác (invB)',
      crossStudentRes.status >= 400 && crossStudentRes.status < 500,
      `status=${crossStudentRes.status}, msg=${crossStudentRes.json?.error || crossStudentRes.json?.message || ''}`
    );

    const overAllocRes = await apiJson(
      staffCookies,
      'POST',
      `/api/admin/finance/payments/${pay2Id}/allocations`,
      {
        allocations: [{ invoice_id: invA2.id, amount: 150_000 }],
      }
    );
    record(
      '3f. Chặn phân bổ vượt số tiền chưa phân bổ của pay2 (150k > 100k)',
      overAllocRes.status >= 400 && overAllocRes.status < 500,
      `status=${overAllocRes.status}, msg=${overAllocRes.json?.error || overAllocRes.json?.message || ''}`
    );

    // 4. Refund auth, partial refund, idempotency, over-refund
    const staffRefundRes = await apiJson(
      staffCookies,
      'POST',
      `/api/admin/finance/payments/${pay1Id}/refund`,
      {
        amount: 100_000,
        reason: 'UAT staff test',
      }
    );
    record(
      '4a. Chặn staff hoàn tiền (403 thiếu finance.refund)',
      staffRefundRes.status === 403,
      `status=${staffRefundRes.status}`
    );

    const ref1Key = `uat-ref1-${suffix}`;
    const ref1Payload = {
      amount: 200_000,
      reason: 'UAT hoàn tiền dư',
      idempotency_key: ref1Key,
    };
    const ref1Res = await apiJson(
      adminCookies,
      'POST',
      `/api/admin/finance/payments/${pay1Id}/refund`,
      ref1Payload
    );
    const ref1Id = ref1Res.json?.data?.id as string | undefined;
    record(
      '4b. Hoàn tiền 1 phần pay1=200k (admin)',
      isCreatedOk(ref1Res.status) && Boolean(ref1Id),
      `status=${ref1Res.status}`
    );

    const ref1DupRes = await apiJson(
      adminCookies,
      'POST',
      `/api/admin/finance/payments/${pay1Id}/refund`,
      ref1Payload
    );
    const { data: dbPay1AfterRef } = await serviceClient
      .from('payments')
      .select('refunded_amount')
      .eq('id', pay1Id)
      .single();
    record(
      '4c. Chống gửi lặp hoàn tiền bằng idempotency_key',
      ref1DupRes.status >= 200 &&
        ref1DupRes.status < 300 &&
        ref1DupRes.json?.data?.id === ref1Id &&
        Number(dbPay1AfterRef?.refunded_amount) === 200_000,
      `status=${ref1DupRes.status}, sameId=${ref1DupRes.json?.data?.id === ref1Id}, refunded=${dbPay1AfterRef?.refunded_amount}`
    );

    const overRefRes = await apiJson(
      adminCookies,
      'POST',
      `/api/admin/finance/payments/${pay1Id}/refund`,
      {
        amount: 1_100_000,
        reason: 'UAT test over refund',
      }
    );
    record(
      '4d. Chặn hoàn tiền vượt số dư có thể hoàn (1.1M > 1.0M)',
      overRefRes.status >= 400 && overRefRes.status < 500,
      `status=${overRefRes.status}, msg=${overRefRes.json?.error || overRefRes.json?.message || ''}`
    );

    // 5. Cancellation guards & overview exclusion (admin)
    const cancelPaidRes = await apiJson(
      adminCookies,
      'POST',
      `/api/admin/finance/invoices/${invA1.id}/cancel`,
      { reason: 'UAT test hủy hóa đơn đã thu' }
    );
    record(
      '5a. Chặn hủy hóa đơn đã thanh toán (invA1)',
      cancelPaidRes.status >= 400 && cancelPaidRes.status < 500,
      `status=${cancelPaidRes.status}, msg=${cancelPaidRes.json?.error || cancelPaidRes.json?.message || ''}`
    );

    const ovBefore = await apiJson(
      adminCookies,
      'GET',
      `/api/admin/finance/overview?academic_year_id=${academicYearId}`
    );
    const totalInvoicedBefore = Number(ovBefore.json?.data?.totalInvoiced ?? NaN);

    const cancelInvBRes = await apiJson(
      adminCookies,
      'POST',
      `/api/admin/finance/invoices/${invB.id}/cancel`,
      { reason: 'UAT hủy hóa đơn chưa thu' }
    );
    const ovAfter = await apiJson(
      adminCookies,
      'GET',
      `/api/admin/finance/overview?academic_year_id=${academicYearId}`
    );
    const totalInvoicedAfter = Number(ovAfter.json?.data?.totalInvoiced ?? NaN);

    record(
      '5b. Hủy hóa đơn chưa thu (invB) thành công & loại khỏi tổng quan công nợ (-800k)',
      cancelInvBRes.status === 200 &&
        cancelInvBRes.json?.data?.status === 'cancelled' &&
        Math.round(totalInvoicedBefore - totalInvoicedAfter) === 800_000,
      `cancelStatus=${cancelInvBRes.status}, invStatus=${cancelInvBRes.json?.data?.status}, delta=${totalInvoicedBefore - totalInvoicedAfter}`
    );

    // 6. Playwright UI smoke verification (admin)
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext();
    await ctx.addCookies(adminCookies);
    const page = await ctx.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const pageErrors: string[] = [];
    const api500s: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().startsWith(BASE_URL) && res.status() >= 500) {
        api500s.push(`${res.status()} ${new URL(res.url()).pathname}`);
      }
    });

    await page.goto(`${BASE_URL}/dashboard/admin/finance`, {
      waitUntil: 'domcontentloaded',
      timeout: 35_000,
    });
    await page.getByRole('button', { name: 'Danh sách hóa đơn', exact: true }).click();
    const classSelect = page.locator('select[aria-label="Lọc theo lớp học"]');
    await classSelect.waitFor({ state: 'visible', timeout: 10_000 });
    await page
      .locator('select[aria-label="Lọc theo lớp học"] option', { hasText: classA.name })
      .first()
      .waitFor({ state: 'attached', timeout: 10_000 });
    await classSelect.selectOption(classA.id);

    const monthInput = page.locator('input[type="month"]');
    if ((await monthInput.count()) > 0) {
      await monthInput.first().fill('2026-10');
    }

    await page
      .waitForFunction(
        (expectedName: string) => (document.body.innerText || '').includes(expectedName),
        studentA.fullName,
        { timeout: 10_000 }
      )
      .catch(() => {});

    const uiBody = await page.locator('body').innerText();
    record(
      '6. Playwright UI lọc hóa đơn lớp A hiển thị đúng studentA, 0 pageerror, 0 5xx',
      uiBody.includes(studentA.fullName) && pageErrors.length === 0 && api500s.length === 0,
      `hasStudentA=${uiBody.includes(studentA.fullName)}, pageErrors=${pageErrors.length}, 5xx=${api500s.length}`
    );
    await ctx.close();

    console.table(checks);
    const failed = checks.filter((c) => !c.pass);
    console.log(
      `\nFINANCE WRITE UAT TOTAL: ${checks.length}, PASSED: ${checks.length - failed.length}, FAILED: ${failed.length}`
    );
    assert.equal(failed.length, 0, `${failed.length} Finance UAT check(s) failed`);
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
  console.error('[uat-finance-lifecycle]', err);
  process.exit(1);
});
