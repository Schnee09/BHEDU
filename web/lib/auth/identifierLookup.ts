import type { SupabaseClient } from '@supabase/supabase-js';

export interface IdentifierProfileCandidate {
  id?: string;
  user_id?: string | null;
  email?: string | null;
  personal_email?: string | null;
  full_name?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  is_managed?: boolean | null;
}

const ROLE_PRIORITY: Record<string, number> = {
  parent: 0,
  owner: 1,
  super_admin: 1,
  admin: 1,
  staff: 1,
  teacher: 1,
  tutor: 1,
  student: 2,
};

function getRolePriority(role?: string | null): number {
  if (!role) return 3;
  return ROLE_PRIORITY[role.toLowerCase()] ?? 3;
}

/**
 * Normalize Vietnamese phone input into candidate formats stored in `profiles.phone`.
 * Returns an empty array if the string does not look like a Vietnamese phone number.
 */
export function normalizePhoneCandidates(raw: string): string[] {
  const trimmed = raw.trim();
  const compact = trimmed.replace(/[\s\-().]/g, '');
  const match = compact.match(/^(\+?84|0)(\d{8,10})$/);
  if (!match) return [];

  const digits = match[2]!;
  return [...new Set([`0${digits}`, `+84${digits}`, `84${digits}`, trimmed])];
}

/**
 * Check whether an account email is a virtual/managed BH-EDU domain
 * that cannot receive external password reset / welcome emails directly.
 */
export function isManagedVirtualEmail(email?: string | null, isManaged?: boolean | null): boolean {
  if (isManaged === true) return true;
  if (!email) return true;
  const lower = email.toLowerCase().trim();
  const isAlwaysVirtualDomain =
    lower.endsWith('@student.bhedu.vn') ||
    lower.endsWith('@parent.bhedu.vn') ||
    lower.endsWith('@id.bhedu.vn') ||
    lower.endsWith('@fake.bhedu.vn');
  if (isAlwaysVirtualDomain) return true;
  if (lower.endsWith('@bhedu.vn')) return isManaged !== false;
  return false;
}

function pickBestCandidate<T extends IdentifierProfileCandidate>(
  rows: T[],
  options?: { exactEmail?: string }
): T | null {
  if (rows.length === 0) return null;

  const targetEmail = options?.exactEmail?.toLowerCase();
  const sorted = [...rows].sort((a, b) => {
    if (targetEmail) {
      const aExact = a.email?.toLowerCase() === targetEmail ? 0 : 1;
      const bExact = b.email?.toLowerCase() === targetEmail ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
    }

    const aActive = a.is_active === false ? 1 : 0;
    const bActive = b.is_active === false ? 1 : 0;
    if (aActive !== bActive) return aActive - bActive;

    return getRolePriority(a.role) - getRolePriority(b.role);
  });

  return sorted[0] ?? null;
}

/**
 * Deterministically resolve a profile by email, personal_email, student/teacher code,
 * Vietnamese phone number (+84 / 09 / spaced), or email slug prefix without crashing on duplicates.
 */
export async function findProfileByIdentifier<T extends IdentifierProfileCandidate>(
  supabase: SupabaseClient,
  rawIdentifier: string,
  selectFields: string
): Promise<T | null> {
  const raw = rawIdentifier.trim();
  if (!raw) return null;

  // 1. Email or personal_email lookup
  if (raw.includes('@')) {
    const lower = raw.toLowerCase();
    const { data } = await supabase
      .from('profiles')
      .select(selectFields)
      .or(`email.eq.${lower},personal_email.eq.${lower}`)
      .limit(10);

    return pickBestCandidate((data || []) as unknown as T[], { exactEmail: lower });
  }

  // 2. Unique institutional codes first (student_code, teacher_code, student_id)
  const upper = raw.toUpperCase();
  const { data: codeMatches } = await supabase
    .from('profiles')
    .select(selectFields)
    .or(`student_code.ilike.${upper},teacher_code.ilike.${upper},student_id.ilike.${raw}`)
    .limit(5);

  const bestCode = pickBestCandidate((codeMatches || []) as unknown as T[]);
  if (bestCode) return bestCode;

  // 3. Phone lookup across normalized VN formats (+84 / 0 / spaced)
  const phoneCandidates = normalizePhoneCandidates(raw);
  if (phoneCandidates.length > 0) {
    const { data: phoneMatches } = await supabase
      .from('profiles')
      .select(selectFields)
      .in('phone', phoneCandidates)
      .limit(10);

    const bestPhone = pickBestCandidate((phoneMatches || []) as unknown as T[]);
    if (bestPhone) return bestPhone;
  }

  // 4. Fallback: email slug prefix (e.g. username before @)
  const lower = raw.toLowerCase();
  const { data: slugMatches } = await supabase
    .from('profiles')
    .select(selectFields)
    .ilike('email', `${lower}@%`)
    .limit(5);

  return pickBestCandidate((slugMatches || []) as unknown as T[]);
}
