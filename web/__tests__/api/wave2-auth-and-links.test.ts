/**
 * @jest-environment node
 */
import {
  findProfileByIdentifier,
  isManagedVirtualEmail,
  normalizePhoneCandidates,
} from '@/lib/auth/identifierLookup';
import { parentStudentLinkSchema } from '@/lib/schemas/requests/links';
import { generatePasswordResetEmail, generateWelcomeEmail } from '@/lib/email/emailService';
import { GET as getGuardians } from '@/app/api/admin/students/[id]/guardians/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { canAccessStudent } from '@/lib/auth/classAccess';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

describe('identifierLookup helpers', () => {
  it('normalizes Vietnamese phone formats (+84, 0, spaces)', () => {
    const candidates = normalizePhoneCandidates('+84 912 345 678');
    expect(candidates).toContain('0912345678');
    expect(candidates).toContain('+84912345678');
    expect(candidates).toContain('84912345678');
    expect(normalizePhoneCandidates('HS20260001')).toEqual([]);
  });

  it('recognizes all managed virtual domains including @parent.bhedu.vn and @bhedu.vn', () => {
    expect(isManagedVirtualEmail('ph.0912345678@parent.bhedu.vn')).toBe(true);
    expect(isManagedVirtualEmail('staff@bhedu.vn')).toBe(true);
    expect(isManagedVirtualEmail('hs2026001@student.bhedu.vn')).toBe(true);
    expect(isManagedVirtualEmail('parent@gmail.com', false)).toBe(false);
    expect(isManagedVirtualEmail('parent@gmail.com', true)).toBe(true);
  });

  it('resolves personal_email to the auth email and prefers exact email matches', async () => {
    const query: any = {
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'p-1',
            email: 'ph.0912345678@parent.bhedu.vn',
            personal_email: 'mom@gmail.com',
            role: 'parent',
            is_active: true,
          },
        ],
      }),
    };
    const supabase = { from: jest.fn(() => query) } as any;

    const match = await findProfileByIdentifier(supabase, 'Mom@Gmail.com', 'id, email, role');
    expect(match?.email).toBe('ph.0912345678@parent.bhedu.vn');
  });

  it('prefers the active parent account when phone is shared with a student', async () => {
    const codeQuery: any = {
      select: jest.fn().mockReturnThis(),
      or: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: [] }),
    };
    const phoneQuery: any = {
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [
          {
            id: 's-1',
            email: 'hs2026001@student.bhedu.vn',
            role: 'student',
            is_active: true,
          },
          {
            id: 'p-1',
            email: 'ph.0901234567@parent.bhedu.vn',
            role: 'parent',
            is_active: true,
          },
        ],
      }),
    };
    const supabase = {
      from: jest.fn().mockReturnValueOnce(codeQuery).mockReturnValueOnce(phoneQuery),
    } as any;

    const match = await findProfileByIdentifier(supabase, '+84 901 234 567', 'id, email, role');
    expect(match?.id).toBe('p-1');
    expect(phoneQuery.in).toHaveBeenCalledWith(
      'phone',
      expect.arrayContaining(['0901234567', '+84901234567'])
    );
  });
});

describe('parentStudentLinkSchema', () => {
  it('accepts parent and grandparent relationships matching the DB CHECK constraint', () => {
    const studentId = '11111111-1111-4111-8111-111111111111';
    expect(
      parentStudentLinkSchema.safeParse({ student_id: studentId, relationship: 'parent' }).success
    ).toBe(true);
    expect(
      parentStudentLinkSchema.safeParse({ student_id: studentId, relationship: 'grandparent' })
        .success
    ).toBe(true);
  });
});

describe('GET /api/admin/students/[id]/guardians combined sources', () => {
  it('returns both parent_student_links and guardians records together', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(true);

    const profileQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'student-1' }, error: null }),
    };
    const linkQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      neq: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'link-1',
            parent_id: 'parent-1',
            relationship: 'mother',
            status: 'approved',
            notes: null,
            created_at: '2026-01-01T00:00:00.000Z',
            parent: { full_name: 'Trần Thị B', phone: '0901112222', email: 'b@example.com' },
          },
        ],
        error: null,
      }),
    };
    const guardianQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnValueOnce({
        order: jest.fn().mockResolvedValue({
          data: [
            {
              id: 'guardian-1',
              student_id: 'student-1',
              name: 'Nguyễn Văn A',
              relationship: 'father',
              phone: '0903334444',
              email: null,
              is_primary_contact: false,
              is_emergency_contact: true,
              created_at: '2026-01-02T00:00:00.000Z',
              updated_at: '2026-01-02T00:00:00.000Z',
            },
          ],
          error: null,
        }),
      }),
    };

    jest.mocked(getDataClient).mockResolvedValue({
      supabase: {
        from: jest.fn((table: string) => {
          if (table === 'profiles') return profileQuery;
          if (table === 'parent_student_links') return linkQuery;
          return guardianQuery;
        }),
      },
    } as any);

    const response = await getGuardians(
      new Request('http://localhost/api/admin/students/student-1/guardians') as any,
      { params: Promise.resolve({ id: 'student-1' }) }
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toHaveLength(2);
    expect(json.data[0]).toMatchObject({
      id: 'link-1',
      source: 'parent_link',
      link_status: 'approved',
      name: 'Trần Thị B',
    });
    expect(json.data[1]).toMatchObject({
      id: 'guardian-1',
      source: 'guardian',
      name: 'Nguyễn Văn A',
    });
  });
});

describe('Vietnamese email templates', () => {
  it('renders localized welcome and password reset emails with HTML escaping', () => {
    const welcome = generateWelcomeEmail({
      firstName: '<script>Lan</script>',
      email: 'lan@bhedu.vn',
      password: 'Pass&<123>',
      role: 'parent',
      loginUrl: 'https://bhedu.vercel.app/login',
    });
    expect(welcome.html).toContain('Chào mừng đến với BH-EDU');
    expect(welcome.html).toContain('Phụ huynh');
    expect(welcome.html).not.toContain('<script>');
    expect(welcome.html).toContain('&lt;script&gt;Lan&lt;/script&gt;');

    const reset = generatePasswordResetEmail({
      firstName: '<b>Minh</b>',
      newPassword: 'New<Pass>123',
      loginUrl: 'https://bhedu.vercel.app/login',
    });
    expect(reset.html).toContain('Đặt lại mật khẩu');
    expect(reset.html).toContain('&lt;b&gt;Minh&lt;/b&gt;');
    expect(reset.html).not.toContain('<b>Minh</b>');
  });
});
