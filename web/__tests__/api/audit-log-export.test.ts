/**
 * @jest-environment node
 */
import { GET } from '@/app/api/admin/monitoring/audit-logs/route';
import { getAuthContext } from '@/lib/auth/guard';
import { queryAuditLogs } from '@/lib/auth/auditLog';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/auditLog', () => ({ queryAuditLogs: jest.fn() }));

describe('GET /api/admin/monitoring/audit-logs CSV', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'auditor-1' },
      role: 'admin',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it('exports only filtered logs and neutralizes formula values', async () => {
    jest.mocked(queryAuditLogs).mockReturnValue([
      {
        timestamp: Date.UTC(2026, 11, 4),
        type: 'authz.access.denied',
        userEmail: '=HYPERLINK("https://evil.test")',
        success: false,
        reason: '+malicious formula',
      },
    ]);

    const response = await GET(
      new Request(
        'http://localhost/api/admin/monitoring/audit-logs?format=csv&hours=12&type=authz.access.denied'
      )
    );
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(queryAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'authz.access.denied' })
    );
    expect(csv).toContain('"\'=HYPERLINK(""https://evil.test"")"');
    expect(csv).toContain('"\'+malicious formula"');
  });

  it('bounds malformed time windows before querying logs', async () => {
    jest.mocked(queryAuditLogs).mockReturnValue([]);
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 4));

    await GET(
      new Request('http://localhost/api/admin/monitoring/audit-logs?format=csv&hours=invalid')
    );

    expect(queryAuditLogs).toHaveBeenCalledWith(
      expect.objectContaining({ startTime: Date.UTC(2026, 11, 3) })
    );
    now.mockRestore();
  });
});
