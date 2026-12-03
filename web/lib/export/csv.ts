const SPREADSHEET_FORMULA_PREFIX = /^\s*[=+\-@]/;

/**
 * Encode an untrusted value as a quoted CSV cell.
 * Prefix formula-like strings so spreadsheet applications treat them as text.
 */
export function encodeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = typeof value === 'string' && SPREADSHEET_FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function encodeCsvRow(values: unknown[]): string {
  return values.map(encodeCsvCell).join(',');
}
