import { z } from 'zod';
import { CENTER_TIME_ZONE } from '@/lib/enrollments/effectiveDates';

export const TUITION_REMINDER_SETTINGS_KEY = 'tuition_reminder_config';

export type ReminderAudience = 'parents_only' | 'parents_and_students' | 'parents_fallback_student';

export type ReminderInvoiceScope = 'due_soon_and_overdue' | 'overdue_only';

export type ReminderScheduleMode = 'daily' | 'weekly' | 'monthly';

export interface TuitionReminderConfig {
  enabled: boolean;
  /** 0..23 in Asia/Ho_Chi_Minh timezone */
  send_hour: number;
  schedule_mode: ReminderScheduleMode;
  /** 0 = Sunday .. 6 = Saturday */
  days_of_week: number[];
  /** 1..28 */
  days_of_month: number[];
  audience: ReminderAudience;
  invoice_scope: ReminderInvoiceScope;
  /** 0..30 */
  days_before_due: number;
  /** 1..30 */
  cooldown_days: number;
  excluded_student_ids: string[];
  last_auto_run_date?: string | null;
  last_auto_run_at?: string | null;
  last_auto_sent_count?: number;
}

export const DEFAULT_TUITION_REMINDER_CONFIG: TuitionReminderConfig = {
  enabled: true,
  send_hour: 15,
  schedule_mode: 'daily',
  days_of_week: [1, 3, 5],
  days_of_month: [5, 10, 15],
  audience: 'parents_only',
  invoice_scope: 'due_soon_and_overdue',
  days_before_due: 3,
  cooldown_days: 7,
  excluded_student_ids: [],
  last_auto_run_date: null,
  last_auto_run_at: null,
  last_auto_sent_count: 0,
};

const uniqueSortedInts = (values: number[]): number[] =>
  Array.from(new Set(values)).sort((a, b) => a - b);

export const reminderAudienceSchema = z.enum([
  'parents_only',
  'parents_and_students',
  'parents_fallback_student',
]);

export const reminderInvoiceScopeSchema = z.enum(['due_soon_and_overdue', 'overdue_only']);

export const reminderScheduleModeSchema = z.enum(['daily', 'weekly', 'monthly']);

export const tuitionReminderConfigUpdateSchema = z
  .object({
    enabled: z.boolean(),
    send_hour: z.number().int().min(0).max(23),
    schedule_mode: reminderScheduleModeSchema,
    days_of_week: z.array(z.number().int().min(0).max(6)).transform(uniqueSortedInts),
    days_of_month: z.array(z.number().int().min(1).max(28)).transform(uniqueSortedInts),
    audience: reminderAudienceSchema,
    invoice_scope: reminderInvoiceScopeSchema,
    days_before_due: z.number().int().min(0).max(30),
    cooldown_days: z.number().int().min(1).max(30),
    excluded_student_ids: z
      .array(z.string().uuid('ID học sinh không hợp lệ'))
      .transform((ids) => Array.from(new Set(ids))),
  })
  .superRefine((data, ctx) => {
    if (data.schedule_mode === 'weekly' && data.days_of_week.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['days_of_week'],
        message: 'Vui lòng chọn ít nhất 1 thứ trong tuần',
      });
    }
    if (data.schedule_mode === 'monthly' && data.days_of_month.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['days_of_month'],
        message: 'Vui lòng chọn ít nhất 1 ngày trong tháng',
      });
    }
  });

export type TuitionReminderConfigUpdate = z.infer<typeof tuitionReminderConfigUpdateSchema>;

export function normalizeTuitionReminderConfig(raw: unknown): TuitionReminderConfig {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  const enabled =
    typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_TUITION_REMINDER_CONFIG.enabled;

  const rawHour = Number(input.send_hour);
  const send_hour =
    Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23
      ? rawHour
      : DEFAULT_TUITION_REMINDER_CONFIG.send_hour;

  const parsedMode = reminderScheduleModeSchema.safeParse(input.schedule_mode);
  const schedule_mode = parsedMode.success
    ? parsedMode.data
    : DEFAULT_TUITION_REMINDER_CONFIG.schedule_mode;

  const rawDow = Array.isArray(input.days_of_week)
    ? uniqueSortedInts(
        input.days_of_week
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v >= 0 && v <= 6)
      )
    : [];
  const days_of_week =
    rawDow.length > 0 ? rawDow : [...DEFAULT_TUITION_REMINDER_CONFIG.days_of_week];

  const rawDom = Array.isArray(input.days_of_month)
    ? uniqueSortedInts(
        input.days_of_month
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v >= 1 && v <= 28)
      )
    : [];
  const days_of_month =
    rawDom.length > 0 ? rawDom : [...DEFAULT_TUITION_REMINDER_CONFIG.days_of_month];

  const parsedAudience = reminderAudienceSchema.safeParse(input.audience);
  const audience = parsedAudience.success
    ? parsedAudience.data
    : DEFAULT_TUITION_REMINDER_CONFIG.audience;

  const parsedScope = reminderInvoiceScopeSchema.safeParse(input.invoice_scope);
  const invoice_scope = parsedScope.success
    ? parsedScope.data
    : DEFAULT_TUITION_REMINDER_CONFIG.invoice_scope;

  const rawDaysBefore = Number(input.days_before_due);
  const days_before_due =
    Number.isInteger(rawDaysBefore) && rawDaysBefore >= 0 && rawDaysBefore <= 30
      ? rawDaysBefore
      : DEFAULT_TUITION_REMINDER_CONFIG.days_before_due;

  const rawCooldown = Number(input.cooldown_days);
  const cooldown_days =
    Number.isInteger(rawCooldown) && rawCooldown >= 1 && rawCooldown <= 30
      ? rawCooldown
      : DEFAULT_TUITION_REMINDER_CONFIG.cooldown_days;

  const excluded_student_ids = Array.isArray(input.excluded_student_ids)
    ? Array.from(
        new Set(
          input.excluded_student_ids.filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0
          )
        )
      )
    : [];

  const last_auto_run_date =
    typeof input.last_auto_run_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(input.last_auto_run_date)
      ? input.last_auto_run_date
      : null;

  const last_auto_run_at =
    typeof input.last_auto_run_at === 'string' && input.last_auto_run_at.length > 0
      ? input.last_auto_run_at
      : null;

  const rawSentCount = Number(input.last_auto_sent_count);
  const last_auto_sent_count =
    Number.isFinite(rawSentCount) && rawSentCount >= 0 ? Math.floor(rawSentCount) : 0;

  return {
    enabled,
    send_hour,
    schedule_mode,
    days_of_week,
    days_of_month,
    audience,
    invoice_scope,
    days_before_due,
    cooldown_days,
    excluded_student_ids,
    last_auto_run_date,
    last_auto_run_at,
    last_auto_sent_count,
  };
}

export interface VietnamNowParts {
  dateIso: string;
  hour: number;
  dayOfWeek: number;
  dayOfMonth: number;
}

export function getVietnamNowParts(now: Date = new Date()): VietnamNowParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CENTER_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hourRaw = Number(get('hour'));
  const hour = Number.isFinite(hourRaw) ? hourRaw % 24 : 0;
  const dateIso = `${year}-${month}-${day}`;
  const dayOfMonth = Number(day);
  const dayOfWeek = new Date(Date.UTC(Number(year), Number(month) - 1, dayOfMonth)).getUTCDay();

  return {
    dateIso,
    hour,
    dayOfWeek,
    dayOfMonth,
  };
}

export interface AutoReminderDecision {
  shouldRun: boolean;
  reason: 'scheduled' | 'disabled' | 'already_ran_today' | 'day_not_scheduled' | 'hour_not_matched';
  dateIso: string;
  hour: number;
}

export function shouldRunAutoReminderNow(
  config: TuitionReminderConfig,
  now: Date = new Date()
): AutoReminderDecision {
  const { dateIso, hour, dayOfWeek, dayOfMonth } = getVietnamNowParts(now);

  if (!config.enabled) {
    return { shouldRun: false, reason: 'disabled', dateIso, hour };
  }

  if (config.last_auto_run_date === dateIso) {
    return { shouldRun: false, reason: 'already_ran_today', dateIso, hour };
  }

  if (config.schedule_mode === 'weekly' && !config.days_of_week.includes(dayOfWeek)) {
    return { shouldRun: false, reason: 'day_not_scheduled', dateIso, hour };
  }

  if (config.schedule_mode === 'monthly' && !config.days_of_month.includes(dayOfMonth)) {
    return { shouldRun: false, reason: 'day_not_scheduled', dateIso, hour };
  }

  const maxHour = Math.min(23, config.send_hour + 1);
  if (hour < config.send_hour || hour > maxHour) {
    return { shouldRun: false, reason: 'hour_not_matched', dateIso, hour };
  }

  return { shouldRun: true, reason: 'scheduled', dateIso, hour };
}
