/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET as GET_INVOICES } from '@/app/api/admin/finance/invoices/route';
import { GET as GET_OVERVIEW } from '@/app/api/admin/finance/overview/route';
import { GET as GET_DISCOUNTS } from '@/app/api/admin/finance/discounts/route';
import { GET as GET_TUITION_RATES } from '@/app/api/admin/finance/tuition-rates/route';
import { GET as GET_TUITION_MATRIX } from '@/app/api/admin/finance/tuition-matrix/route';
import { GET as GET_WORK_QUEUE } from '@/app/api/admin/finance/work-queue/route';
import { POST as POST_CONFIRM_TX } from '@/app/api/admin/finance/statements/transactions/[id]/confirm/route';
import { GET as GET_TX_CONTEXT } from '@/app/api/admin/finance/statements/transactions/[id]/context/route';
import { POST as POST_IGNORE_TX } from '@/app/api/admin/finance/statements/transactions/[id]/ignore/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const VALID_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('finance route validation and error mapping', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1', email: 'staff@bhedu.vn', full_name: 'Staff' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it('rejects invalid UUID and month parameters with 400', async () => {
    expect(
      (
        await GET_INVOICES(
          new NextRequest('http://localhost/api/admin/finance/invoices?class_id=bad-id')
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_OVERVIEW(
          new NextRequest('http://localhost/api/admin/finance/overview?academic_year_id=bad-id')
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_DISCOUNTS(
          new NextRequest('http://localhost/api/admin/finance/discounts?academic_year_id=bad-id')
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_TUITION_RATES(
          new NextRequest(
            'http://localhost/api/admin/finance/tuition-rates?academic_year_id=bad-id'
          )
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_TUITION_MATRIX(
          new NextRequest(
            `http://localhost/api/admin/finance/tuition-matrix?class_id=${VALID_UUID}&academic_year_id=${VALID_UUID_2}&months=2026-13-01`
          )
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_WORK_QUEUE(
          new NextRequest('http://localhost/api/admin/finance/work-queue?academic_year_id=bad-id')
        )
      ).status
    ).toBe(400);

    expect(
      (
        await GET_TX_CONTEXT(
          new NextRequest(
            'http://localhost/api/admin/finance/statements/transactions/bad-id/context'
          ),
          { params: Promise.resolve({ id: 'bad-id' }) }
        )
      ).status
    ).toBe(400);

    expect(
      (
        await POST_IGNORE_TX(
          new NextRequest(
            'http://localhost/api/admin/finance/statements/transactions/bad-id/ignore',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reason: 'Giao dịch nội bộ' }),
            }
          ),
          { params: Promise.resolve({ id: 'bad-id' }) }
        )
      ).status
    ).toBe(400);

    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('maps confirm_bank_transaction_payment RPC errors to 400 and 409', async () => {
    const rpcValidation = jest.fn().mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'Payment and invoice must belong to the same student' },
    });
    jest.mocked(createServiceClient).mockReturnValue({ rpc: rpcValidation } as never);

    const req = () =>
      new NextRequest(
        `http://localhost/api/admin/finance/statements/transactions/${VALID_UUID}/confirm`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: VALID_UUID,
            payment_method_id: VALID_UUID_2,
            allocations: [],
          }),
        }
      );

    const badRes = await POST_CONFIRM_TX(req(), {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(badRes.status).toBe(400);

    const rpcConflict = jest.fn().mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'duplicate transaction' },
    });
    jest.mocked(createServiceClient).mockReturnValue({ rpc: rpcConflict } as never);

    const conflictRes = await POST_CONFIRM_TX(req(), {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(conflictRes.status).toBe(409);
  });
});
