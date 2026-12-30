/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import {
  GET as getReminderSettings,
  PUT as putReminderSettings,
} from '@/app/api/admin/finance/reminder-settings/route';
import { POST as postManualReminders } from '@/app/api/admin/finance/reminders/route';
import { GET as getCronReminders } from '@/app/api/cron/tuition-reminders/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(async () => true),
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/notifications/fcm', () => ({
  sendPushToUsers: jest.fn(async () => ({ sent: 1, failed: 0 })),
}));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

const STAFF_AUTH = {
  profile: {
    id: '11111111-1111-4111-8111-111111111111',
    user_id: '11111111-1111-4111-8111-111111111111',
    email: 'staff@bhedu.vn',
    role: 'staff',
    full_name: 'Lễ tân',
  },
  authorized: true,
};

const STUDENT_1 = '22222222-2222-4222-8222-222222222222';
const STUDENT_2 = '33333333-3333-4333-8333-333333333333';
const PARENT_1 = '44444444-4444-4444-8444-444444444444';
const AY_1 = '55555555-5555-4555-8555-555555555555';

describe('Tuition reminder settings & scheduling APIs', () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CRON_SECRET = 'test-secret-123';
    (getAuthContext as jest.Mock).mockResolvedValue(STAFF_AUTH);
  });

  afterAll(() => {
    process.env.CRON_SECRET = originalCronSecret;
  });

  it('GET/PUT /api/admin/finance/reminder-settings persists config and preserves last_auto_run metadata', async () => {
    let savedPayload: any = null;
    const upsertMock = jest.fn(async (payload: any) => {
      savedPayload = payload;
      return { error: null };
    });

    (createServiceClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'settings') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    value_json: {
                      enabled: true,
                      send_hour: 15,
                      last_auto_run_date: '2026-12-29',
                      last_auto_run_at: '2026-12-29T08:00:00.000Z',
                      last_auto_sent_count: 12,
                    },
                  },
                  error: null,
                }),
              }),
            }),
            upsert: upsertMock,
          };
        }
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockResolvedValue({
                data: [{ id: STUDENT_1, full_name: 'Minh Anh', student_code: 'HS01' }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'audit_logs') {
          return { insert: jest.fn().mockResolvedValue({ error: null }) };
        }
        return {};
      }),
    });

    const getRes = await getReminderSettings(
      new NextRequest('http://localhost/api/admin/finance/reminder-settings')
    );
    const getJson = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getJson.data.config.send_hour).toBe(15);
    expect(getJson.data.cronSecretConfigured).toBe(true);

    const putRes = await putReminderSettings(
      new NextRequest('http://localhost/api/admin/finance/reminder-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: true,
          send_hour: 16,
          schedule_mode: 'weekly',
          days_of_week: [1, 3, 5],
          days_of_month: [5],
          audience: 'parents_fallback_student',
          invoice_scope: 'overdue_only',
          days_before_due: 3,
          cooldown_days: 5,
          excluded_student_ids: [STUDENT_1],
        }),
      })
    );
    const putJson = await putRes.json();
    expect(putRes.status).toBe(200);
    expect(savedPayload.value_json.send_hour).toBe(16);
    expect(savedPayload.value_json.last_auto_run_date).toBe('2026-12-29');
    expect(savedPayload.value_json.last_auto_sent_count).toBe(12);
    expect(putJson.data.excluded_students).toEqual([
      { id: STUDENT_1, full_name: 'Minh Anh', student_code: 'HS01' },
    ]);
  });

  it('POST /api/admin/finance/reminders supports explicit student_ids and audience override', async () => {
    const insertedChunks: any[] = [];
    (createServiceClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'settings') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    value_json: {
                      audience: 'parents_only',
                      excluded_student_ids: [STUDENT_1],
                    },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'invoices') {
          const chain: any = {};
          for (const m of ['select', 'eq', 'not', 'order']) {
            chain[m] = jest.fn().mockReturnValue(chain);
          }
          chain.range = jest.fn().mockResolvedValue({
            data: [
              {
                id: 'inv-1',
                invoice_number: 'HP-1',
                student_id: STUDENT_1,
                class_id: 'cls-1',
                total_amount: 500000,
                paid_amount: 0,
                due_date: '2026-12-20',
                status: 'overdue',
                student: { full_name: 'Học sinh 1', student_code: 'HS01' },
              },
              {
                id: 'inv-2',
                invoice_number: 'HP-2',
                student_id: STUDENT_2,
                class_id: 'cls-1',
                total_amount: 600000,
                paid_amount: 0,
                due_date: '2026-12-20',
                status: 'overdue',
                student: { full_name: 'Học sinh 2', student_code: 'HS02' },
              },
            ],
            error: null,
          });
          return chain;
        }
        if (table === 'parent_student_links') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockReturnValue({
                eq: jest.fn().mockResolvedValue({
                  data: [{ parent_id: PARENT_1, student_id: STUDENT_2, status: 'approved' }],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'classes') {
          return {
            select: jest.fn().mockReturnValue({
              in: jest.fn().mockResolvedValue({
                data: [{ id: 'cls-1', name: '9T1' }],
                error: null,
              }),
            }),
          };
        }
        if (table === 'notifications') {
          return {
            insert: jest.fn(async (rows: any[]) => {
              insertedChunks.push(...rows);
              return { error: null };
            }),
          };
        }
        return {};
      }),
    });

    // Manually ticking STUDENT_1 even though excluded + parents_fallback_student => sends to STUDENT_1 directly
    const res = await postManualReminders(
      new NextRequest('http://localhost/api/admin/finance/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academic_year_id: AY_1,
          audience: 'parents_fallback_student',
          student_ids: [STUDENT_1],
          dry_run: false,
        }),
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.sentCount).toBe(1);
    expect(insertedChunks).toHaveLength(1);
    expect(insertedChunks[0].user_id).toBe(STUDENT_1);
  });

  it('GET /api/cron/tuition-reminders skips when outside configured Vietnam hour', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-30T03:00:00Z')); // 10:00 VN
    try {
      (createServiceClient as jest.Mock).mockReturnValue({
        from: jest.fn(() => ({
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { value_json: { enabled: true, send_hour: 15, schedule_mode: 'daily' } },
                error: null,
              }),
            }),
          }),
        })),
      });

      const res = await getCronReminders(
        new NextRequest('http://localhost/api/cron/tuition-reminders', {
          headers: { authorization: 'Bearer test-secret-123' },
        })
      );
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.skipped).toBe(true);
      expect(json.reason).toBe('hour_not_matched');
      expect(json.configuredHourVn).toBe(15);
    } finally {
      jest.useRealTimers();
    }
  });
});
