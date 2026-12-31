export type TutoringSessionStatus = 'scheduled' | 'completed' | 'cancelled' | 'makeup';

const STATUS_PREFIX_MAP: Record<Exclude<TutoringSessionStatus, 'scheduled'>, string> = {
  completed: '[Hoàn thành]',
  cancelled: '[Hủy ca]',
  makeup: '[Học bù]',
};

const PREFIX_MATCHERS: Array<{
  status: Exclude<TutoringSessionStatus, 'scheduled'>;
  regex: RegExp;
}> = [
  { status: 'completed', regex: /^\[hoàn thành\]\s*/i },
  { status: 'cancelled', regex: /^\[hủy ca\]\s*/i },
  { status: 'makeup', regex: /^\[học bù\]\s*/i },
];

export const TUTORING_STATUS_LABELS: Record<TutoringSessionStatus, string> = {
  scheduled: 'Đã xếp',
  completed: 'Hoàn thành',
  cancelled: 'Hủy ca',
  makeup: 'Học bù',
};

/**
 * Returns the YYYY-MM-DD date of the Monday starting the week
 * containing `date` in Vietnam timezone (Asia/Ho_Chi_Minh).
 */
export function getVietnamWeekStartDate(date: Date = new Date()): string {
  const vnDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

  const [year, month, day] = vnDateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(year!, month! - 1, day!));
  const jsDay = utc.getUTCDay(); // 0=Sun..6=Sat
  const diffFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  utc.setUTCDate(utc.getUTCDate() - diffFromMonday);

  return utc.toISOString().slice(0, 10);
}

/**
 * Formats a tutoring session status and optional feedback into a single
 * weekly_notes text value visible across Web & Flutter timetables.
 */
export function formatTutoringSessionNote(
  status: TutoringSessionStatus,
  feedback?: string | null
): string {
  const trimmedFeedback = (feedback ?? '').trim();
  if (status === 'scheduled') {
    return trimmedFeedback;
  }
  const prefix = STATUS_PREFIX_MAP[status];
  return trimmedFeedback ? `${prefix} ${trimmedFeedback}` : prefix;
}

/**
 * Parses a weekly_notes string back into structured tutoring status & feedback.
 */
export function parseTutoringSessionNote(raw?: string | null): {
  status: TutoringSessionStatus;
  feedback: string;
} {
  const text = (raw ?? '').trim();
  if (!text) {
    return { status: 'scheduled', feedback: '' };
  }

  for (const matcher of PREFIX_MATCHERS) {
    if (matcher.regex.test(text)) {
      return {
        status: matcher.status,
        feedback: text.replace(matcher.regex, '').trim(),
      };
    }
  }

  return { status: 'scheduled', feedback: text };
}
