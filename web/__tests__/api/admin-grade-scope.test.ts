/**
 * @jest-environment node
 */
import { DELETE, GET, PATCH } from '@/app/api/admin/grades/[id]/route';
import { canAccessClass } from '@/lib/auth/classAccess';
import { getDataClient } from '@/lib/auth/dataClient';

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: jest.fn().mockResolvedValue({
    authorized: true,
    profile: { id: 'teacher-1', email: 'teacher@example.com' },
    role: 'teacher',
  }),
}));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessClass: jest.fn() }));
jest.mock('@/lib/auth/dataClient', () => ({ getDataClient: jest.fn() }));

const query: any = {};
for (const method of ['select', 'eq', 'is']) {
  query[method] = jest.fn(() => query);
}
query.update = jest.fn(() => query);
query.single = jest.fn();
query.maybeSingle = jest.fn();
const auditInsert = jest.fn();
const from = jest.fn((table: string) => (table === 'audit_logs' ? { insert: auditInsert } : query));

const context = { params: Promise.resolve({ id: 'grade-1' }) } as any;

function request(method: 'GET' | 'PATCH' | 'DELETE') {
  const value: any = new Request('http://localhost/api/admin/grades/grade-1', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'PATCH' ? JSON.stringify({ score: 8 }) : undefined,
  });
  value.nextUrl = new URL(value.url);
  return value;
}

describe('admin grade detail class scope', () => {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getDataClient).mockResolvedValue({ supabase: { from } } as any);
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.is.mockReturnValue(query);
    query.update.mockReturnValue(query);
    query.single.mockResolvedValue({
      data: { id: 'grade-1', class_id: 'class-2', assignment_id: null },
      error: null,
    });
    query.maybeSingle.mockResolvedValue({ data: { id: 'grade-1' }, error: null });
    auditInsert.mockResolvedValue({ error: null });
    jest.mocked(canAccessClass).mockResolvedValue(false);
  });

  afterAll(() => consoleError.mockRestore());

  it.each([
    ['view', GET, 'GET'],
    ['update', PATCH, 'PATCH'],
    ['delete', DELETE, 'DELETE'],
  ] as const)('blocks %s outside the assigned classes', async (_name, handler, method) => {
    const response = await handler(request(method), context);

    expect(response.status).toBe(403);
    expect(canAccessClass).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'teacher-1', role: 'teacher' }),
      'class-2'
    );
    expect(query.update).not.toHaveBeenCalled();
  });

  it.each([
    ['soft-deletes an accessible grade', { id: 'grade-1' }, null, 200],
    ['returns not found when the grade disappears', null, null, 404],
    ['reports a soft-delete failure', null, { message: 'update failed' }, 500],
  ] as const)('%s', async (_name, deletedGrade, error, expectedStatus) => {
    jest.mocked(canAccessClass).mockResolvedValue(true);
    query.maybeSingle.mockResolvedValue({ data: deletedGrade, error });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(query.update).toHaveBeenCalledWith({
      deleted_at: expect.any(String),
      updated_at: expect.any(String),
    });
    expect(query.select).toHaveBeenLastCalledWith('id');
    expect(auditInsert).toHaveBeenCalledTimes(expectedStatus === 200 ? 1 : 0);
  });

  it.each([
    ['returns not found when the grade does not exist', { code: 'PGRST116' }, 404],
    ['reports a failure when the grade lookup fails', { code: 'PGRST500', message: 'failed' }, 500],
  ] as const)('%s', async (_name, error, expectedStatus) => {
    query.single.mockResolvedValue({ data: null, error });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(expectedStatus);
    expect(canAccessClass).not.toHaveBeenCalled();
    expect(query.update).not.toHaveBeenCalled();
  });

  it('keeps a successful deletion response when audit logging fails', async () => {
    jest.mocked(canAccessClass).mockResolvedValue(true);
    auditInsert.mockResolvedValue({ error: { message: 'audit failed' } });

    const response = await DELETE(request('DELETE'), context);

    expect(response.status).toBe(200);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });
});
