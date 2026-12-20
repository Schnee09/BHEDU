/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST as POST_PAYMENT } from '@/app/api/admin/finance/payments/route';
import { POST as POST_ALLOCATE } from '@/app/api/admin/finance/payments/[id]/allocations/route';
import { POST as POST_REFUND } from '@/app/api/admin/finance/payments/[id]/refund/route';
import { POST as POST_INVOICE_PAY } from '@/app/api/admin/finance/invoices/[id]/pay/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';
import { financeService } from '@/lib/services';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));
jest.mock('@/lib/services', () => ({
  financeService: {
    payInvoice: jest.fn(),
  },
}));

const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
const METHOD_ID = '22222222-2222-4222-8222-222222222222';
const INVOICE_A_ID = '33333333-3333-4333-8333-333333333333';
const INVOICE_B_ID = '44444444-4444-4444-8444-444444444444';
const PAYMENT_ID = '55555555-5555-4555-8555-555555555555';

describe('finance payment mutation routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'staff-1', email: 'staff@bhedu.vn', full_name: 'Staff' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it('forwards Idempotency-Key and multi-class allocations on POST /api/admin/finance/payments', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: { id: PAYMENT_ID, amount: 1_800_000, status: 'completed' },
      error: null,
    });
    jest.mocked(createServiceClient).mockReturnValue({ rpc } as never);

    const request = new NextRequest('http://localhost/api/admin/finance/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': 'idem-header-1',
      },
      body: JSON.stringify({
        student_id: STUDENT_ID,
        amount: 1_800_000,
        payment_method_id: METHOD_ID,
        allocations: [
          { invoice_id: INVOICE_A_ID, amount: 1_000_000 },
          { invoice_id: INVOICE_B_ID, amount: 800_000 },
        ],
      }),
    });

    const response = await POST_PAYMENT(request);
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith(
      'record_student_payment_atomic',
      expect.objectContaining({
        p_student_id: STUDENT_ID,
        p_amount: 1_800_000,
        p_received_by: 'staff-1',
        p_idempotency_key: 'idem-header-1',
      })
    );
  });

  it('returns 400 when allocate_student_payment_atomic rejects cross-student or over-balance allocation', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'Payment and invoice must belong to the same student' },
    });
    jest.mocked(createServiceClient).mockReturnValue({ rpc } as never);

    const request = new NextRequest(
      `http://localhost/api/admin/finance/payments/${PAYMENT_ID}/allocations`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'idem-alloc-header',
        },
        body: JSON.stringify({
          allocations: [{ invoice_id: INVOICE_A_ID, amount: 500_000 }],
        }),
      }
    );

    const response = await POST_ALLOCATE(request, {
      params: Promise.resolve({ id: PAYMENT_ID }),
    });
    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe('Khoản thanh toán và hóa đơn phải thuộc cùng một học sinh.');
  });

  it('forwards Idempotency-Key and maps refund conflicts to 409', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { code: '23505', message: 'Duplicate refund idempotency key' },
    });
    jest.mocked(createServiceClient).mockReturnValue({ rpc } as never);

    const request = new NextRequest(
      `http://localhost/api/admin/finance/payments/${PAYMENT_ID}/refund`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'idem-refund-header',
        },
        body: JSON.stringify({
          amount: 300_000,
          reason: 'Thu trùng học phí',
        }),
      }
    );

    const response = await POST_REFUND(request, {
      params: Promise.resolve({ id: PAYMENT_ID }),
    });
    expect(response.status).toBe(409);
    expect(rpc).toHaveBeenCalledWith(
      'refund_payment_atomic',
      expect.objectContaining({
        p_payment_id: PAYMENT_ID,
        p_amount: 300_000,
        p_refunded_by: 'staff-1',
        p_idempotency_key: 'idem-refund-header',
      })
    );
  });

  it('forwards received_by and Idempotency-Key on POST /api/admin/finance/invoices/[id]/pay', async () => {
    jest.mocked(financeService.payInvoice).mockResolvedValue({
      id: PAYMENT_ID,
      amount: 500_000,
    } as Awaited<ReturnType<typeof financeService.payInvoice>>);

    const request = new NextRequest(
      `http://localhost/api/admin/finance/invoices/${INVOICE_A_ID}/pay`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'idem-invoice-pay',
        },
        body: JSON.stringify({
          amount: 500_000,
          payment_method_id: METHOD_ID,
        }),
      }
    );

    const response = await POST_INVOICE_PAY(request, {
      params: Promise.resolve({ id: INVOICE_A_ID }),
    });
    expect(response.status).toBe(200);
    expect(financeService.payInvoice).toHaveBeenCalledWith(
      INVOICE_A_ID,
      expect.objectContaining({
        received_by: 'staff-1',
        idempotency_key: 'idem-invoice-pay',
      })
    );
  });
});
