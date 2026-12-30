import {
  DEFAULT_TUITION_REMINDER_CONFIG,
  normalizeTuitionReminderConfig,
  shouldRunAutoReminderNow,
  tuitionReminderConfigUpdateSchema,
} from '../reminderSettings';

describe('tuition reminder settings helper', () => {
  it('defaults to 15:00 Vietnam time daily for parents_only', () => {
    expect(DEFAULT_TUITION_REMINDER_CONFIG.enabled).toBe(true);
    expect(DEFAULT_TUITION_REMINDER_CONFIG.send_hour).toBe(15);
    expect(DEFAULT_TUITION_REMINDER_CONFIG.schedule_mode).toBe('daily');
    expect(DEFAULT_TUITION_REMINDER_CONFIG.audience).toBe('parents_only');
    expect(normalizeTuitionReminderConfig(null)).toEqual(DEFAULT_TUITION_REMINDER_CONFIG);
  });

  it('matches 15:00 VN (08:00 UTC) and allows 1-hour grace window (16:00 VN)', () => {
    const cfg = normalizeTuitionReminderConfig({
      enabled: true,
      send_hour: 15,
      schedule_mode: 'daily',
      last_auto_run_date: null,
    });

    // 2026-12-30T08:00:00Z = 15:00 Asia/Ho_Chi_Minh
    expect(shouldRunAutoReminderNow(cfg, new Date('2026-12-30T08:00:00Z'))).toMatchObject({
      shouldRun: true,
      reason: 'scheduled',
      dateIso: '2026-12-30',
      hour: 15,
    });

    // 2026-12-30T09:10:00Z = 16:10 Asia/Ho_Chi_Minh (grace window)
    expect(shouldRunAutoReminderNow(cfg, new Date('2026-12-30T09:10:00Z'))).toMatchObject({
      shouldRun: true,
      reason: 'scheduled',
      hour: 16,
    });

    // 2026-12-30T07:59:00Z = 14:59 Asia/Ho_Chi_Minh (too early)
    expect(shouldRunAutoReminderNow(cfg, new Date('2026-12-30T07:59:00Z'))).toMatchObject({
      shouldRun: false,
      reason: 'hour_not_matched',
      hour: 14,
    });

    // 2026-12-30T10:00:00Z = 17:00 Asia/Ho_Chi_Minh (past grace window)
    expect(shouldRunAutoReminderNow(cfg, new Date('2026-12-30T10:00:00Z'))).toMatchObject({
      shouldRun: false,
      reason: 'hour_not_matched',
      hour: 17,
    });
  });

  it('skips when disabled, already ran today, or day does not match weekly/monthly schedule', () => {
    const wednesday15Vn = new Date('2026-12-30T08:05:00Z'); // Wed (3), day 30

    expect(
      shouldRunAutoReminderNow(
        { ...DEFAULT_TUITION_REMINDER_CONFIG, enabled: false },
        wednesday15Vn
      )
    ).toMatchObject({ shouldRun: false, reason: 'disabled' });

    expect(
      shouldRunAutoReminderNow(
        { ...DEFAULT_TUITION_REMINDER_CONFIG, last_auto_run_date: '2026-12-30' },
        wednesday15Vn
      )
    ).toMatchObject({ shouldRun: false, reason: 'already_ran_today' });

    expect(
      shouldRunAutoReminderNow(
        {
          ...DEFAULT_TUITION_REMINDER_CONFIG,
          schedule_mode: 'weekly',
          days_of_week: [1, 5], // Mon, Fri
        },
        wednesday15Vn
      )
    ).toMatchObject({ shouldRun: false, reason: 'day_not_scheduled' });

    expect(
      shouldRunAutoReminderNow(
        {
          ...DEFAULT_TUITION_REMINDER_CONFIG,
          schedule_mode: 'monthly',
          days_of_month: [5, 10, 15],
        },
        new Date('2026-12-15T08:00:00Z')
      )
    ).toMatchObject({ shouldRun: true, reason: 'scheduled' });
  });

  it('validates update schema strictly for weekly/monthly days', () => {
    const badWeekly = tuitionReminderConfigUpdateSchema.safeParse({
      enabled: true,
      send_hour: 15,
      schedule_mode: 'weekly',
      days_of_week: [],
      days_of_month: [5],
      audience: 'parents_only',
      invoice_scope: 'due_soon_and_overdue',
      days_before_due: 3,
      cooldown_days: 7,
      excluded_student_ids: [],
    });
    expect(badWeekly.success).toBe(false);

    const valid = tuitionReminderConfigUpdateSchema.safeParse({
      enabled: true,
      send_hour: 15,
      schedule_mode: 'monthly',
      days_of_week: [5, 1, 1],
      days_of_month: [15, 5, 15],
      audience: 'parents_fallback_student',
      invoice_scope: 'overdue_only',
      days_before_due: 3,
      cooldown_days: 5,
      excluded_student_ids: ['11111111-1111-4111-8111-111111111111'],
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.days_of_week).toEqual([1, 5]);
      expect(valid.data.days_of_month).toEqual([5, 15]);
    }
  });
});
