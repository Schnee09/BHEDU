/**
 * @jest-environment node
 */
import { GET, POST } from '@/app/api/admin/students/[id]/guardians/route';
import { getAuthContext } from '@/lib/auth/guard';
import { getDataClient } from '@/lib/auth/dataClient';
import { canAccessStudent } from '@/lib/auth/classAccess';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
}));

const studentLookup = jest.fn();

function request(body: unknown) {
  return new Request('http://localhost/api/admin/students/student-1/guardians', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }) as any;
}

describe('guardian persistence', () => {
  const rpc = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'admin-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(true);

    const profiles = {
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: studentLookup,
          })),
        })),
      })),
    };
    studentLookup.mockResolvedValue({ data: { id: 'student-1' }, error: null });
    rpc.mockResolvedValue({
      data: null,
      error: { message: 'relation guardians does not exist' },
    });

    (getDataClient as jest.Mock).mockResolvedValue({
      supabase: {
        from: jest.fn(() => profiles),
        rpc,
      },
    });
  });

  it('returns an error instead of a temporary success record when storage fails', async () => {
    const response = await POST(request({ name: 'Nguyễn Văn Bình', phone: '0901234567' }), {
      params: Promise.resolve({ id: 'student-1' }),
    });
    const json = await response.json();

    expect(response.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.data).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain('temp-');
  });

  it('creates a primary guardian atomically', async () => {
    rpc.mockResolvedValue({ data: { id: 'guardian-1' }, error: null });

    const response = await POST(request({ name: 'Người giám hộ A', is_primary_contact: true }), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      'create_guardian_atomic',
      expect.objectContaining({
        p_student_id: 'student-1',
        p_name: 'Người giám hộ A',
        p_is_primary_contact: true,
      })
    );
  });

  it.each([
    ['returns not found when the student does not exist', null, null, 404],
    ['reports a failure when student verification fails', null, { message: 'query failed' }, 500],
  ] as const)('%s', async (_name, student, error, expectedStatus) => {
    studentLookup.mockResolvedValue({ data: student, error });

    const response = await POST(request({ name: 'Người giám hộ A' }), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(expectedStatus);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects an empty RPC result instead of reporting a false success', async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    const response = await POST(request({ name: 'Người giám hộ A' }), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(500);
  });

  it.each([
    ['a non-object body', null],
    ['a non-string name', { name: 123 }],
    ['an empty name', { name: '   ' }],
    ['an overly long name', { name: 'a'.repeat(201) }],
    ['an invalid relationship', { name: 'Phụ huynh A', relationship: 'friend' }],
    ['an invalid email', { name: 'Phụ huynh A', email: 'not-an-email' }],
    ['a non-string phone', { name: 'Phụ huynh A', phone: 123 }],
    ['a non-boolean primary flag', { name: 'Phụ huynh A', is_primary_contact: 'yes' }],
  ])('rejects %s before writing to storage', async (_label, body) => {
    const response = await POST(request(body), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('requires students.view to read guardians', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'student-2' },
      role: 'student',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await GET(
      new Request('http://localhost/api/admin/students/student-1/guardians') as any,
      { params: Promise.resolve({ id: 'student-1' }) }
    );

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'students.view');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('requires students.edit to create a guardian', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const response = await POST(request({ name: 'Người giám hộ' }), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(403);
    expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), 'students.edit');
    expect(getDataClient).not.toHaveBeenCalled();
  });

  it('rejects guardian creation outside the student scope', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await POST(request({ name: 'Người giám hộ' }), {
      params: Promise.resolve({ id: 'student-1' }),
    });

    expect(response.status).toBe(403);
  });

  it('rejects guardian reads outside the student scope', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'teacher-1' },
      role: 'teacher',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    jest.mocked(canAccessStudent).mockResolvedValue(false);

    const response = await GET(
      new Request('http://localhost/api/admin/students/student-1/guardians') as any,
      { params: Promise.resolve({ id: 'student-1' }) }
    );

    expect(response.status).toBe(403);
    expect(canAccessStudent).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'teacher-1', role: 'teacher' },
      'student-1'
    );
  });
});
