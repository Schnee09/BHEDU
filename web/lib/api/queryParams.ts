interface BoundedIntegerOptions {
  defaultValue: number;
  min?: number;
  max: number;
}

export function parseBoundedInteger(
  value: string | null | undefined,
  { defaultValue, min = 1, max }: BoundedIntegerOptions
): number {
  if (value === null || value === undefined || value.trim() === '') return defaultValue;

  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return defaultValue;

  return Math.min(max, Math.max(min, parsed));
}
