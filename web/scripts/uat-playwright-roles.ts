import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { chromium, type BrowserContext, type Page } from 'playwright';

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

const PORT = Number.parseInt(process.env.UAT_PORT || '3198', 10);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const serviceClient = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

interface UatCheck {
  role: string;
  flow: string;
  pass: boolean;
  detail: string;
}

async function mintBrowserCookiesForEmail(
  email: string
): Promise<Parameters<BrowserContext['addCookies']>[0]> {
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

async function waitUntilServerReady(serverExitRef: { exited: boolean; logs: string[] }) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (serverExitRef.exited) {
      throw new Error(`Next dev server exited early:\n${serverExitRef.logs.join('')}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Next dev server did not respond within 90s:\n${serverExitRef.logs.join('')}`);
}

async function visitAndCheck(
  context: BrowserContext,
  role: string,
  routePath: string,
  options: {
    expectText?: string[];
    expectOptionText?: string[];
    forbidText?: string[];
    expectRedirectToUnauthorizedOrLogin?: boolean;
    mobile?: boolean;
    afterNavigate?: (page: Page) => Promise<void>;
  } = {}
): Promise<UatCheck> {
  const page = await context.newPage();
  if (options.mobile) {
    await page.setViewportSize({ width: 390, height: 844 });
  } else {
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  const pageErrors: string[] = [];
  const api500s: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.url().startsWith(BASE_URL) && res.status() >= 500) {
      api500s.push(`${res.status()} ${new URL(res.url()).pathname}`);
    }
  });

  try {
    await page.goto(`${BASE_URL}${routePath}`, { waitUntil: 'domcontentloaded', timeout: 35_000 });
    await page.waitForTimeout(2_500);

    if (options.afterNavigate) {
      await options.afterNavigate(page);
      await page.waitForTimeout(1_000);
    }

    if (
      options.expectText &&
      options.expectText.length > 0 &&
      !options.expectRedirectToUnauthorizedOrLogin
    ) {
      await page
        .waitForFunction(
          (targets: string[]) => {
            const text = (document.body.innerText || '').toLowerCase();
            return targets.every((t) => text.includes(t.toLowerCase()));
          },
          options.expectText,
          { timeout: 8_000 }
        )
        .catch(() => {
          // Reported below in missingTexts if still absent
        });
    }

    const finalPath = new URL(page.url()).pathname;
    const bodyText = await page.locator('body').innerText();
    const optionTexts = options.expectOptionText?.length
      ? await page.locator('select option').allTextContents()
      : [];

    if (options.expectRedirectToUnauthorizedOrLogin) {
      const blocked =
        finalPath.includes('/unauthorized') ||
        finalPath.includes('/login') ||
        finalPath === '/dashboard' ||
        /không có quyền|không được phép|từ chối|unauthorized/i.test(bodyText);
      return {
        role,
        flow: `${routePath} (access guard)`,
        pass: blocked && pageErrors.length === 0,
        detail: `final=${finalPath}, pageErrors=${pageErrors.length}`,
      };
    }

    const overflow = options.mobile
      ? await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 4)
      : false;

    const missingTexts = [
      ...(options.expectText || []).filter(
        (txt) => !bodyText.toLowerCase().includes(txt.toLowerCase())
      ),
      ...(options.expectOptionText || []).filter(
        (txt) => !optionTexts.some((opt) => opt.toLowerCase().includes(txt.toLowerCase()))
      ),
    ];
    const leakedTexts = (options.forbidText || []).filter((txt) =>
      bodyText.toLowerCase().includes(txt.toLowerCase())
    );

    const notRedirectedToLogin =
      !finalPath.includes('/login') && !finalPath.includes('/unauthorized');
    const pass =
      notRedirectedToLogin &&
      pageErrors.length === 0 &&
      api500s.length === 0 &&
      missingTexts.length === 0 &&
      leakedTexts.length === 0 &&
      !overflow;

    const details = [
      `url=${finalPath}`,
      pageErrors.length ? `pageErrors=${pageErrors.join('; ')}` : null,
      api500s.length ? `5xx=${api500s.join('; ')}` : null,
      missingTexts.length ? `missing=[${missingTexts.join(', ')}]` : null,
      leakedTexts.length ? `leaked=[${leakedTexts.join(', ')}]` : null,
      overflow ? 'mobileOverflow=true' : null,
    ]
      .filter(Boolean)
      .join(' | ');

    const check: UatCheck = {
      role,
      flow: `${routePath}${options.mobile ? ' (mobile)' : ''}`,
      pass,
      detail: details,
    };
    console.log(
      `[UAT] ${check.pass ? 'PASS' : 'FAIL'} ${check.role} ${check.flow} (${check.detail})`
    );
    return check;
  } finally {
    await page.close();
  }
}

async function createEphemeralUatActors() {
  const suffix = crypto.randomBytes(4).toString('hex');
  const createdAuthIds: string[] = [];
  const createdProfileIds: string[] = [];
  let createdClassId: string | null = null;
  let createdSlotId: string | null = null;
  let createdEnrollmentId: string | null = null;
  let createdLinkId: string | null = null;

  const createProfile = async (role: 'teacher' | 'parent' | 'student', fullName: string) => {
    const email = `uat.${role}.${suffix}@bhedu-uat.local`;
    const studentCode =
      role === 'student' ? `HS2026${String(Math.floor(9000 + Math.random() * 999))}` : null;
    const { data: authRes, error: authErr } = await serviceClient.auth.admin.createUser({
      email,
      password: `${crypto.randomBytes(12).toString('hex')}Aa1!`,
      email_confirm: true,
      user_metadata: { role, full_name: fullName },
    });
    if (authErr || !authRes.user) {
      throw new Error(`Failed to create ephemeral UAT ${role}: ${authErr?.message}`);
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
          account_status: 'active',
          is_active: true,
          student_code: studentCode,
        },
        { onConflict: 'user_id' }
      )
      .select('id, email')
      .single();

    if (profErr || !profile) {
      throw new Error(`Failed to upsert ephemeral profile ${role}: ${profErr?.message}`);
    }
    createdProfileIds.push(profile.id);
    return { profileId: profile.id as string, email: profile.email as string };
  };

  // Clean up any leftover ephemeral UAT users from interrupted runs
  const { data: staleProfiles } = await serviceClient
    .from('profiles')
    .select('id, user_id')
    .like('email', 'uat.%@bhedu-uat.local');
  if (staleProfiles && staleProfiles.length > 0) {
    const staleProfileIds = staleProfiles.map((p) => p.id);
    await serviceClient.from('student_profiles').delete().in('profile_id', staleProfileIds);
    await serviceClient.from('teacher_profiles').delete().in('profile_id', staleProfileIds);
    await serviceClient.from('user_activity_logs').delete().in('user_id', staleProfileIds);
    await serviceClient.from('profiles').delete().in('id', staleProfileIds);
    for (const p of staleProfiles) {
      if (p.user_id) await serviceClient.auth.admin.deleteUser(p.user_id);
    }
  }

  const cleanup = async () => {
    if (createdEnrollmentId) {
      await serviceClient
        .from('enrollment_events')
        .delete()
        .eq('enrollment_id', createdEnrollmentId);
      await serviceClient.from('enrollments').delete().eq('id', createdEnrollmentId);
    }
    if (createdSlotId) {
      await serviceClient.from('timetable_slots').delete().eq('id', createdSlotId);
    }
    if (createdLinkId) {
      await serviceClient.from('parent_student_links').delete().eq('id', createdLinkId);
    }
    if (createdClassId) {
      await serviceClient.from('classes').delete().eq('id', createdClassId);
    }
    if (createdProfileIds.length > 0) {
      await serviceClient.from('user_activity_logs').delete().in('user_id', createdProfileIds);
      await serviceClient.from('profiles').delete().in('id', createdProfileIds);
    }
    for (const authId of createdAuthIds) {
      await serviceClient.auth.admin.deleteUser(authId);
    }
  };

  try {
    const [teacher, parent, student] = await Promise.all([
      createProfile('teacher', 'Giáo Viên UAT'),
      createProfile('parent', 'Phụ Huynh UAT'),
      createProfile('student', 'Học Sinh UAT'),
    ]);

    const { data: ay } = await serviceClient
      .from('academic_years')
      .select('id')
      .eq('is_current', true)
      .maybeSingle();
    const { data: subj } = await serviceClient.from('subjects').select('id').limit(1).maybeSingle();

    const { data: cls, error: clsErr } = await serviceClient
      .from('classes')
      .insert({
        name: `UAT-CLS-${suffix}`,
        teacher_id: teacher.profileId,
        academic_year_id: ay?.id || null,
        subject_id: subj?.id || null,
        grade_level: '10',
        capacity: 15,
        max_capacity: 15,
        status: 'active',
      })
      .select('id, name')
      .single();
    if (clsErr || !cls) throw new Error(`Failed UAT class: ${clsErr?.message}`);
    createdClassId = cls.id;

    const { data: slot } = await serviceClient
      .from('timetable_slots')
      .insert({
        class_id: cls.id,
        teacher_id: teacher.profileId,
        subject_id: subj?.id || null,
        day_of_week: 0,
        start_time: '19:00:00',
        end_time: '20:30:00',
      })
      .select('id')
      .single();
    if (slot) createdSlotId = slot.id;

    const { data: enr } = await serviceClient
      .from('enrollments')
      .insert({
        student_id: student.profileId,
        class_id: cls.id,
        status: 'enrolled',
        enrollment_date: '2026-09-01',
      })
      .select('id')
      .single();
    if (enr) createdEnrollmentId = enr.id;

    // Link ephemeral parent ONLY to real Pilot student HS20260113 (Phạm Thành Trung, class 12L1)
    const { data: pilotStudent } = await serviceClient
      .from('profiles')
      .select('id, full_name, student_code')
      .eq('student_code', 'HS20260113')
      .maybeSingle();

    if (pilotStudent) {
      const { data: link } = await serviceClient
        .from('parent_student_links')
        .insert({
          parent_id: parent.profileId,
          student_id: pilotStudent.id,
          status: 'approved',
        })
        .select('id')
        .single();
      if (link) createdLinkId = link.id;
    }

    return {
      teacher,
      parent,
      student,
      uatClassName: cls.name as string,
      linkedPilotStudentName: pilotStudent?.full_name || 'Phạm Thành Trung',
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
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  let uatActors: Awaited<ReturnType<typeof createEphemeralUatActors>> | null = null;

  try {
    await waitUntilServerReady(serverState);
    uatActors = await createEphemeralUatActors();
    browser = await chromium.launch({ headless: true });

    const runRole = async (
      roleLabel: string,
      email: string,
      fn: (ctx: BrowserContext) => Promise<void>
    ) => {
      const cookies = await mintBrowserCookiesForEmail(email);
      const ctx = await browser!.newContext();
      await ctx.addCookies(cookies);
      try {
        await fn(ctx);
      } finally {
        await ctx.close();
      }
    };

    // 1. Owner
    await runRole('owner', 'owner@bhedu.vn', async (ctx) => {
      checks.push(await visitAndCheck(ctx, 'owner', '/dashboard'));
      checks.push(
        await visitAndCheck(ctx, 'owner', '/dashboard/admin/finance', {
          expectOptionText: ['12L1', '11L1'],
          afterNavigate: async (page) => {
            await page.getByRole('button', { name: 'Danh sách hóa đơn', exact: true }).click();
            await page
              .locator('select[aria-label="Lọc theo lớp học"] option')
              .first()
              .waitFor({ state: 'attached', timeout: 8_000 })
              .catch(() => {});
          },
        })
      );
      checks.push(await visitAndCheck(ctx, 'owner', '/dashboard/admin/finance', { mobile: true }));
      checks.push(await visitAndCheck(ctx, 'owner', '/dashboard/admin/audit'));
      checks.push(await visitAndCheck(ctx, 'owner', '/dashboard/reports'));
    });

    // 2. Admin
    await runRole('admin', 'admin@bhedu.vn', async (ctx) => {
      checks.push(
        await visitAndCheck(ctx, 'admin', '/dashboard/classes', {
          expectText: ['12L1', '11L1'],
        })
      );
      checks.push(
        await visitAndCheck(ctx, 'admin', '/dashboard/students', {
          expectText: ['HS20260113'],
        })
      );
      checks.push(await visitAndCheck(ctx, 'admin', '/dashboard/students', { mobile: true }));
      checks.push(
        await visitAndCheck(ctx, 'admin', '/dashboard/admin/enrollments', {
          expectText: ['12L1'],
        })
      );
      checks.push(await visitAndCheck(ctx, 'admin', '/dashboard/timetable'));
      checks.push(
        await visitAndCheck(ctx, 'admin', '/dashboard/admin/import/tong-hop', {
          expectText: ['Tong_Hop_HP', '28a11957-8f58-4efc-bb82-b078d661bd11'],
        })
      );
    });

    // 3. Staff / Reception
    await runRole('staff', 'staff@bhedu.vn', async (ctx) => {
      checks.push(await visitAndCheck(ctx, 'staff', '/dashboard/admin/reception'));
      checks.push(
        await visitAndCheck(ctx, 'staff', '/dashboard/admin/reception', { mobile: true })
      );
      checks.push(await visitAndCheck(ctx, 'staff', '/dashboard/admin/finance'));
      checks.push(await visitAndCheck(ctx, 'staff', '/dashboard/requests'));
    });

    // 4. Teacher (ephemeral UAT teacher assigned to UAT-CLS only)
    await runRole('teacher', uatActors.teacher.email, async (ctx) => {
      checks.push(
        await visitAndCheck(ctx, 'teacher', '/dashboard/teacher/classes', {
          expectText: [uatActors!.uatClassName],
          forbidText: ['12L1', '11L1'],
        })
      );
      checks.push(await visitAndCheck(ctx, 'teacher', '/dashboard/attendance/mark'));
      checks.push(await visitAndCheck(ctx, 'teacher', '/dashboard/grades'));
      checks.push(
        await visitAndCheck(ctx, 'teacher', '/dashboard/admin/finance', {
          expectRedirectToUnauthorizedOrLogin: true,
        })
      );
    });

    // 5. Parent (ephemeral UAT parent approved ONLY for HS20260113 in 12L1)
    await runRole('parent', uatActors.parent.email, async (ctx) => {
      checks.push(
        await visitAndCheck(ctx, 'parent', '/dashboard/parent', {
          expectText: [uatActors!.linkedPilotStudentName],
          forbidText: ['Nguyễn Quang Huy', '11L1'],
        })
      );
      checks.push(await visitAndCheck(ctx, 'parent', '/dashboard/parent', { mobile: true }));
      checks.push(
        await visitAndCheck(ctx, 'parent', '/dashboard/admin/finance', {
          expectRedirectToUnauthorizedOrLogin: true,
        })
      );
    });

    // 6. Student (ephemeral UAT student enrolled in UAT-CLS only)
    await runRole('student', uatActors.student.email, async (ctx) => {
      checks.push(
        await visitAndCheck(ctx, 'student', '/dashboard/student', {
          forbidText: ['Phạm Thành Trung', '12L1'],
        })
      );
      checks.push(await visitAndCheck(ctx, 'student', '/dashboard/my-schedule'));
      checks.push(await visitAndCheck(ctx, 'student', '/dashboard/grades'));
      checks.push(await visitAndCheck(ctx, 'student', '/dashboard/requests'));
      checks.push(
        await visitAndCheck(ctx, 'student', '/dashboard/admin/finance', {
          expectRedirectToUnauthorizedOrLogin: true,
        })
      );
    });

    console.table(checks);
    const failed = checks.filter((c) => !c.pass);
    console.log(
      `\nUAT TOTAL: ${checks.length}, PASSED: ${checks.length - failed.length}, FAILED: ${failed.length}`
    );
    assert.equal(failed.length, 0, `${failed.length} UAT check(s) failed`);
  } finally {
    if (browser) await browser.close();
    if (uatActors) await uatActors.cleanup();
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
  console.error('[uat-playwright-roles]', err);
  process.exit(1);
});
