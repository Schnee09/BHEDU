import { getCurrentDateOnly, isValidDateOnly } from '@/lib/enrollments/effectiveDates';
import { formatDateISO } from '@/lib/utils/date';

const EXCEL_EPOCH_OFFSET_DAYS = 25_569;
const MILLISECONDS_PER_DAY = 86_400_000;

/** Normalize an Excel cell value to a date-only string without shifting local calendar dates. */
export function normalizeExcelDate(value: unknown, fallbackDate = getCurrentDateOnly()): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? fallbackDate : formatDateISO(value);
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    const timestamp = Math.round((value - EXCEL_EPOCH_OFFSET_DAYS) * MILLISECONDS_PER_DAY);
    return new Date(timestamp).toISOString().slice(0, 10);
  }

  if (typeof value === 'string') {
    const normalized = value.trim();
    if (isValidDateOnly(normalized)) return normalized;
  }

  return fallbackDate;
}
