/**
 * @jest-environment node
 */
import {
  buildTuitionLedger,
  buildTuitionLedgerCsv,
  classifyPaymentChannel,
  type TuitionLedgerPaymentInput,
} from '@/lib/finance/tuitionLedger';

const mockGetAuthContext = jest.fn();
const mockFetchAllPages = jest.fn();
const mockAcademicYearQuery = jest.fn();

jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: (...args: any[]) => mockGetAuthContext(...args),
}));

jest.mock('@/lib/supabase/paginate', () => ({
  fetchAllPages: (...args: any[]) => mockFetchAllPages(...args),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      if (table === 'academic_years') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: mockAcademicYearQuery,
            }),
          }),
        };
      }
      return {};
    },
  }),
}));

import { GET } from '@/app/api/admin/finance/ledger/route';

function makeRequest(query = '') {
  const url = `http://localhost/api/admin/finance/ledger${query}`;
  const req: any = new Request(url);
  req.nextUrl = {
    pathname: '/api/admin/finance/ledger',
    searchParams: new URLSearchParams(query.replace(/^\?/, '')),
  };
  return req;
}

const SAMPLE_PAYMENTS: TuitionLedgerPaymentInput[] = [
  {
    id: 'p-1',
    receipt_number: 'PT-001',
    amount: 1500000,
    refunded_amount: 0,
    payment_date: '2026-12-05',
    status: 'received',
    student: { id: 's-1', full_name: 'Nguyễn Văn A', student_code: 'HS001' },
    payment_method: { id: 'm-1', name: 'Tiền mặt', type: 'cash' },
    invoice: { id: 'i-1', invoice_number: 'HD-2026-01' },
    allocations: [],
  },
  {
    id: 'p-2',
    receipt_number: 'PT-002',
    amount: 2000000,
    refunded_amount: 500000,
    payment_date: '2026-12-10',
    status: 'verified',
    reference_number: 'FT26344001',
    notes: '=SUM(A1:A2)',
    student: { id: 's-2', full_name: 'Trần Thị B', student_code: 'HS002' },
    payment_method: { id: 'm-2', name: 'Chuyển khoản VietQR', type: 'bank_transfer' },
    allocations: [
      { id: 'a-1', amount: 2000000, invoice: { id: 'i-2', invoice_number: 'HD-2026-02' } },
    ],
  },
  {
    id: 'p-3',
    receipt_number: 'PT-003',
    amount: 999000,
    refunded_amount: 0,
    payment_date: '2026-12-11',
    status: 'cancelled',
    student: { id: 's-3', full_name: 'Lê C', student_code: 'HS003' },
    payment_method: { id: 'm-1', name: 'Tiền mặt', type: 'cash' },
  },
];

describe('tuitionLedger helper', () => {
  it('classifies cash, bank transfer, VietQR, and other accurately', () => {
    expect(classifyPaymentChannel({ type: 'cash', name: 'Cash' })).toBe('cash');
    expect(classifyPaymentChannel({ type: 'manual', name: 'Tiền mặt tại quầy' })).toBe('cash');
    expect(classifyPaymentChannel({ type: 'bank_transfer', name: 'Ngân hàng' })).toBe(
      'bank_transfer'
    );
    expect(classifyPaymentChannel({ type: 'other', name: 'Chuyển khoản VietQR' })).toBe(
      'bank_transfer'
    );
    expect(classifyPaymentChannel({ type: 'wallet', name: 'Ví điện tử' })).toBe('other');
    expect(classifyPaymentChannel(null)).toBe('other');
  });

  it('aggregates cash vs bank totals and ignores cancelled payments', () => {
    const ledger = buildTuitionLedger(SAMPLE_PAYMENTS);
    expect(ledger.rows).toHaveLength(2);
    expect(ledger.summary).toEqual({
      count: 2,
      grossTotal: 3500000,
      refundedTotal: 500000,
      netTotal: 3000000,
      cashCount: 1,
      cashGross: 1500000,
      cashNet: 1500000,
      bankCount: 1,
      bankGross: 2000000,
      bankNet: 1500000,
      otherCount: 0,
      otherGross: 0,
      otherNet: 0,
    });
  });

  it('builds Excel-friendly UTF-8 BOM CSV with disclaimer and formula escaping', () => {
    const ledger = buildTuitionLedger(SAMPLE_PAYMENTS);
    const csv = buildTuitionLedgerCsv(ledger, 'Tháng 2026-12');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('không thay thế hóa đơn điện tử');
    expect(csv).toContain('"' + "'=SUM(A1:A2)" + '"');
    expect(csv).toContain('Trong đó - Tiền mặt');
    expect(csv).toContain('Trong đó - Chuyển khoản');
  });
});

describe('GET /api/admin/finance/ledger', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthContext.mockResolvedValue({
      authorized: true,
      role: 'admin',
      user: { id: 'admin-1', email: 'admin@bhedu.vn' },
      profile: { id: 'admin-1', role: 'admin', email: 'admin@bhedu.vn' },
    });
    mockFetchAllPages.mockResolvedValue(SAMPLE_PAYMENTS);
    mockAcademicYearQuery.mockResolvedValue({ data: null, error: null });
  });

  it('returns JSON ledger with rows, summary, and csv for a valid month', async () => {
    const res = await GET(makeRequest('?month=2026-12'), { params: Promise.resolve({}) } as any);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.periodLabel).toBe('Tháng 2026-12');
    expect(json.data.rows).toHaveLength(2);
    expect(json.data.summary.netTotal).toBe(3000000);
    expect(json.data.csv).toContain('SỔ THU HỌC PHÍ NỘI BỘ');
  });

  it('returns text/csv download when format=csv', async () => {
    const res = await GET(makeRequest('?month=2026-12&format=csv'), {
      params: Promise.resolve({}),
    } as any);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    expect(res.headers.get('Content-Disposition')).toContain('so-thu-hoc-phi-2026-12.csv');
    const text = await res.text();
    expect(text).toContain('HS001');
  });

  it('returns 400 on invalid month query', async () => {
    const res = await GET(makeRequest('?month=2026-99'), { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(400);
  });
});
