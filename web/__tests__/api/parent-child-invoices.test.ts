/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/parent/child/[id]/invoices/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(async () => true),
}));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/logger', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

const CHILD_ID = '11111111-1111-4111-8111-111111111111';

describe('GET /api/parent/child/[id]/invoices', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'parent-1', role: 'parent', email: 'parent@bhedu.vn' },
      role: 'parent',
    } as any);
  });

  it('denies access with 403 when parent is not approved for child', async () => {
    const linkQuery: any = {};
    linkQuery.select = jest.fn().mockReturnValue(linkQuery);
    linkQuery.eq = jest.fn().mockReturnValue(linkQuery);
    linkQuery.maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });

    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => linkQuery),
    } as any);

    const response = await GET(
      new NextRequest(`http://localhost/api/parent/child/${CHILD_ID}/invoices`),
      { params: Promise.resolve({ id: CHILD_ID }) }
    );

    expect(response.status).toBe(403);
  });

  it('returns non-cancelled invoices, debt summary, and center bank info for approved child', async () => {
    const linkQuery: any = {};
    linkQuery.select = jest.fn().mockReturnValue(linkQuery);
    linkQuery.eq = jest.fn().mockReturnValue(linkQuery);
    linkQuery.maybeSingle = jest.fn().mockResolvedValue({ data: { id: 'link-1' }, error: null });

    const profileQuery: any = {};
    profileQuery.select = jest.fn().mockReturnValue(profileQuery);
    profileQuery.eq = jest.fn().mockReturnValue(profileQuery);
    profileQuery.maybeSingle = jest.fn().mockResolvedValue({
      data: { id: CHILD_ID, full_name: 'Phạm Thành Trung', student_code: 'HS20260113' },
      error: null,
    });

    const invoicesQuery: any = {};
    invoicesQuery.select = jest.fn().mockReturnValue(invoicesQuery);
    invoicesQuery.eq = jest.fn().mockReturnValue(invoicesQuery);
    invoicesQuery.neq = jest.fn().mockReturnValue(invoicesQuery);
    invoicesQuery.order = jest.fn().mockReturnValue(invoicesQuery);
    invoicesQuery.limit = jest.fn().mockResolvedValue({
      data: [
        {
          id: 'inv-1',
          invoice_number: 'INV-2026-12-001',
          issue_date: '2026-12-01',
          due_date: '2026-12-10',
          total_amount: 1400000,
          paid_amount: 0,
          status: 'overdue',
          notes: 'Lớp 9T1',
          invoice_items: [{ id: 'item-1', description: 'Học phí 9T1 T12', amount: 1400000 }],
        },
        {
          id: 'inv-2',
          invoice_number: 'INV-2026-11-001',
          issue_date: '2026-11-01',
          due_date: '2026-11-10',
          total_amount: 1400000,
          paid_amount: 1400000,
          status: 'paid',
          notes: 'Lớp 9T1',
          invoice_items: [],
        },
      ],
      error: null,
    });

    const settingsQuery: any = {};
    settingsQuery.select = jest.fn().mockReturnValue(settingsQuery);
    settingsQuery.in = jest.fn().mockResolvedValue({
      data: [
        { key: 'bank_name', value: 'Vietcombank' },
        { key: 'bank_account_number', value: '0123456789' },
        { key: 'bank_account_holder', value: 'TRUNG TAM GIAO DUC BUI HOANG' },
      ],
      error: null,
    });

    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'parent_student_links') return linkQuery;
        if (table === 'profiles') return profileQuery;
        if (table === 'invoices') return invoicesQuery;
        return settingsQuery;
      }),
    } as any);

    const response = await GET(
      new NextRequest(`http://localhost/api/parent/child/${CHILD_ID}/invoices`),
      { params: Promise.resolve({ id: CHILD_ID }) }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(invoicesQuery.neq).toHaveBeenCalledWith('status', 'cancelled');
    expect(body.data.summary).toEqual({
      totalInvoiced: 2800000,
      totalPaid: 1400000,
      totalDebt: 1400000,
      openCount: 1,
    });
    expect(body.data.bankInfo.bankName).toBe('Vietcombank');
    expect(body.data.invoices).toHaveLength(2);
  });
});
