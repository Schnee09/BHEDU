/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/finance/payments/route';
import { getAuthContext } from '@/lib/auth/guard';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

const query = {
  select: jest.fn(),
  order: jest.fn(),
  range: jest.fn(),
  in: jest.fn(),
};

function request(search = '') {
  return new NextRequest(`http://localhost/api/admin/finance/payments${search}`);
}

describe('GET /api/admin/finance/payments pagination', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: true,
      profile: { id: 'finance-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
    query.select.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.range.mockReturnValue(query);
    query.in.mockReturnValue(query);
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn(() => query),
    } as unknown as ReturnType<typeof createServiceClient>);
  });

  it('uses validated pagination for the payment query', async () => {
    const response = await GET(request('?page=2&limit=50'));

    expect(response.status).toBe(200);
    expect(query.range).toHaveBeenCalledWith(50, 99);
  });

  it.each(['?page=0', '?page=1.5', '?limit=0', '?limit=101', '?limit=abc'])(
    'rejects invalid pagination: %s',
    async (search) => {
      const response = await GET(request(search));

      expect(response.status).toBe(400);
      expect(createServiceClient).not.toHaveBeenCalled();
    }
  );

  it('rejects non-UUID academic_year_id filter', async () => {
    const response = await GET(request('?academic_year_id=not-a-uuid'));

    expect(response.status).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('includes unallocated payments within the academic year alongside allocated payments', async () => {
    const yearId = '11111111-1111-4111-8111-111111111111';
    const yearQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: yearId, start_date: '2026-08-01', end_date: '2027-07-31' },
        error: null,
      }),
    };
    const allocationQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({
        data: [{ payment_id: 'pay-allocated' }],
        error: null,
      }),
    };
    const directPaymentQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({ data: [], error: null }),
    };
    const unallocatedQuery = {
      select: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      lte: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockResolvedValue({
        data: [
          { id: 'pay-unallocated', allocations: [] },
          { id: 'pay-other-year', allocations: [{ id: 'alloc-other' }] },
        ],
        error: null,
      }),
    };
    const listQuery = {
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      in: jest.fn().mockResolvedValue({
        data: [{ id: 'pay-allocated' }, { id: 'pay-unallocated' }],
        error: null,
        count: 2,
      }),
    };

    const countQuery = {
      select: jest.fn().mockResolvedValue({ count: 2, error: null }),
    };

    let paymentsCalls = 0;
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'academic_years') return yearQuery;
        if (table === 'payment_allocations') return allocationQuery;
        if (table === 'payments') {
          paymentsCalls++;
          if (paymentsCalls === 1) return countQuery;
          if (paymentsCalls === 2) return directPaymentQuery;
          if (paymentsCalls === 3) return unallocatedQuery;
          return listQuery;
        }
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET(request(`?academic_year_id=${yearId}`));

    expect(response.status).toBe(200);
    expect(countQuery.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(unallocatedQuery.in).toHaveBeenCalledWith('status', [
      'completed',
      'received',
      'verified',
      'refunded',
    ]);
    expect(listQuery.in).toHaveBeenCalledWith('id', ['pay-allocated', 'pay-unallocated']);
  });

  it('short-circuits academic year lookups when payments table is empty', async () => {
    const yearId = '11111111-1111-4111-8111-111111111111';
    const countQuery = {
      select: jest.fn().mockResolvedValue({ count: 0, error: null }),
    };
    const fromMock = jest.fn((table: string) => {
      if (table === 'payments') return countQuery;
      throw new Error(`Should not query ${table} when payments table is empty`);
    });
    jest.mocked(createServiceClient).mockReturnValue({
      from: fromMock,
    } as unknown as ReturnType<typeof createServiceClient>);

    const response = await GET(request(`?academic_year_id=${yearId}`));
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data).toEqual([]);
    expect(json.pagination.total).toBe(0);
    expect(fromMock).toHaveBeenCalledTimes(1);
  });
});
