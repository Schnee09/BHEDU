/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as getBankSettings } from '@/app/api/admin/finance/bank-settings/route';
import { PATCH as patchProfile } from '@/app/api/profile/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

describe('bank-settings GET and profile partial PATCH', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the 4 VietQR bank keys for any authenticated active user', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'student-1', is_active: true },
      role: 'student',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const query = {
      select: jest.fn().mockReturnThis(),
      in: jest.fn().mockResolvedValue({
        data: [
          { key: 'bank_name', value: 'Vietcombank' },
          { key: 'bank_branch', value: 'HCM' },
          { key: 'bank_account_number', value: '1234567890' },
          { key: 'bank_account_holder', value: 'TTGD BUI HOANG' },
        ],
        error: null,
      }),
    };
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => query),
    } as never);

    const res = await getBankSettings(
      new Request('http://localhost/api/admin/finance/bank-settings')
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toEqual({
      bankName: 'Vietcombank',
      bankBranch: 'HCM',
      accountNumber: '1234567890',
      accountHolder: 'TTGD BUI HOANG',
    });
  });

  it('preserves omitted fields during PATCH /api/profile', async () => {
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'user-1', is_active: true },
      role: 'teacher',
      user: { id: 'auth-1' },
    } as Awaited<ReturnType<typeof getAuthContext>>);

    const updateSpy = jest.fn();
    const query: any = {};
    query.update = jest.fn((payload: Record<string, unknown>) => {
      updateSpy(payload);
      return query;
    });
    query.eq = jest.fn().mockReturnValue(query);
    query.select = jest.fn().mockReturnValue(query);
    query.maybeSingle = jest.fn().mockResolvedValue({
      data: { id: 'user-1', full_name: 'Nguyễn Văn B', phone: '0901234567' },
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => query),
    } as never);

    const res = await patchProfile(
      new NextRequest('http://localhost/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: 'Nguyễn Văn B', phone: '0901234567' }),
      })
    );

    expect(res.status).toBe(200);
    const sentPayload = updateSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sentPayload.full_name).toBe('Nguyễn Văn B');
    expect(sentPayload.phone).toBe('0901234567');
    expect('address' in sentPayload).toBe(false);
    expect('date_of_birth' in sentPayload).toBe(false);
    expect('personal_email' in sentPayload).toBe(false);
    expect('first_name' in sentPayload).toBe(false);
    expect('last_name' in sentPayload).toBe(false);
  });
});
