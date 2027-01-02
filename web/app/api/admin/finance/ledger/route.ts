import { NextResponse } from 'next/server';
import { apiSuccess, createGetHandler } from '@/lib/api';
import { ValidationError } from '@/lib/api/errors';
import { uuidSchema } from '@/lib/schemas';
import { createServiceClient } from '@/lib/supabase/server';
import { fetchAllPages } from '@/lib/supabase/paginate';
import {
  buildTuitionLedger,
  buildTuitionLedgerCsv,
  classifyPaymentChannel,
  type PaymentChannel,
  type TuitionLedgerPaymentInput,
} from '@/lib/finance/tuitionLedger';

export const dynamic = 'force-dynamic';

const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const VALID_CHANNELS = new Set(['all', 'cash', 'bank_transfer', 'other']);

function getMonthBounds(month: string): { startDate: string; endDate: string } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

function pickOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

/**
 * GET /api/admin/finance/ledger
 * Returns monthly/academic-year tuition receipt ledger separated by Cash vs Bank Transfer.
 * Supports `format=csv` for direct UTF-8 BOM CSV download compatible with Excel.
 */
export const GET = createGetHandler({ permission: 'finance.view' }, async ({ searchParams }) => {
  const month = searchParams.get('month')?.trim() || '';
  const academicYearId = searchParams.get('academic_year_id')?.trim() || '';
  const channelParam = (searchParams.get('channel')?.trim() || 'all').toLowerCase();
  const format = (searchParams.get('format')?.trim() || 'json').toLowerCase();

  if (month && !MONTH_REGEX.test(month)) {
    throw new ValidationError('month must follow YYYY-MM format');
  }
  if (academicYearId && !uuidSchema.safeParse(academicYearId).success) {
    throw new ValidationError('academic_year_id must be a valid UUID');
  }
  if (!VALID_CHANNELS.has(channelParam)) {
    throw new ValidationError('channel must be one of all, cash, bank_transfer, other');
  }

  const supabase = createServiceClient();
  let startDate: string | null = null;
  let endDate: string | null = null;
  let academicYearName: string | null = null;

  if (month) {
    const bounds = getMonthBounds(month);
    startDate = bounds.startDate;
    endDate = bounds.endDate;
  } else if (academicYearId) {
    const { data: year, error: yearError } = await supabase
      .from('academic_years')
      .select('id, name, start_date, end_date')
      .eq('id', academicYearId)
      .maybeSingle();

    if (yearError) {
      throw new Error(`Failed to fetch academic year: ${yearError.message}`);
    }
    if (year) {
      academicYearName = year.name || null;
      startDate = year.start_date || null;
      endDate = year.end_date || null;
    }
  }

  const payments = await fetchAllPages<TuitionLedgerPaymentInput>((from, to) => {
    let query = supabase
      .from('payments')
      .select(
        `
        id, receipt_number, amount, refunded_amount, payment_date, status,
        reference_number, notes, created_at,
        student:profiles!payments_student_id_fkey(id, full_name, student_code),
        payment_method:payment_methods(id, name, type),
        invoice:invoices(id, invoice_number),
        allocations:payment_allocations(id, amount, invoice:invoices(id, invoice_number))
      `
      )
      .in('status', ['completed', 'received', 'verified', 'refunded']);

    if (startDate) {
      query = query.gte('payment_date', startDate);
    }
    if (endDate) {
      query = query.lte('payment_date', endDate);
    }

    return query
      .order('payment_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
  });

  const filteredPayments =
    channelParam === 'all'
      ? payments
      : payments.filter(
          (p) =>
            classifyPaymentChannel(pickOne(p.payment_method)) === (channelParam as PaymentChannel)
        );

  const ledger = buildTuitionLedger(filteredPayments);
  const periodLabel = month
    ? `Tháng ${month}`
    : academicYearName
      ? `Năm học ${academicYearName}`
      : 'Tất cả';
  const csv = buildTuitionLedgerCsv(ledger, periodLabel);

  if (format === 'csv') {
    const filename = `so-thu-hoc-phi-${month || 'tong-hop'}.csv`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  }

  return apiSuccess({
    month: month || null,
    periodLabel,
    rows: ledger.rows,
    summary: ledger.summary,
    csv,
  });
});
