function normalizeUrl(raw: string, ensureHttps = false): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (ensureHttps && !/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Resolve the canonical public base URL for links sent in emails and auth flows.
 * Precedence:
 *   1. NEXT_PUBLIC_APP_URL
 *   2. NEXT_PUBLIC_BASE_URL
 *   3. VERCEL_PROJECT_PRODUCTION_URL
 *   4. VERCEL_URL
 *   5. provided fallback
 */
export function getAppBaseUrl(fallback: string = 'http://localhost:3000'): string {
  const candidates: Array<{ value: string | undefined; ensureHttps?: boolean }> = [
    { value: process.env.NEXT_PUBLIC_APP_URL },
    { value: process.env.NEXT_PUBLIC_BASE_URL },
    { value: process.env.VERCEL_PROJECT_PRODUCTION_URL, ensureHttps: true },
    { value: process.env.VERCEL_URL, ensureHttps: true },
  ];

  for (const candidate of candidates) {
    if (!candidate.value) continue;
    const normalized = normalizeUrl(candidate.value, candidate.ensureHttps);
    if (normalized) return normalized;
  }

  return normalizeUrl(fallback) || 'http://localhost:3000';
}
