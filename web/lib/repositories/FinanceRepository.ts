/**
 * Finance Repository
 *
 * Handles all database operations for tuition, invoices, and payments.
 * Aligned with BH-EDU v5.0 Architecture and SOLID principles.
 */

import { SupabaseClient } from '@supabase/supabase-js';
import { BaseRepository, PaginatedResult } from './base';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { ConflictError, ValidationError } from '@/lib/api/errors';
import { localizeFinanceRpcMessage } from '@/lib/finance/rpcErrors';
import { fetchAllPages } from '@/lib/supabase/paginate';

export interface Invoice {
  id: string;
  invoice_number: string;
  student_id: string;
  student_account_id: string;
  academic_year_id: string;
  class_id?: string | null;
  billing_period?: string | null;
  issue_date: string;
  due_date: string;
  gross_amount?: number | null;
  discount_amount?: number;
  tuition_discount_id?: string | null;
  total_amount: number;
  paid_amount: number;
  status: 'draft' | 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled' | 'sent' | 'refunded';
  notes: string | null;
  created_at: string;
  updated_at: string;
  student?: {
    id: string;
    full_name: string;
    student_code: string | null;
  };
}

export interface Payment {
  id: string;
  student_id: string;
  invoice_id: string | null;
  receipt_number?: string | null;
  payment_method_id: string;
  amount: number;
  reference_number: string | null;
  payment_date: string;
  received_by: string | null;
  notes: string | null;
  refunded_amount?: number;
  idempotency_key?: string | null;
  status: 'pending' | 'received' | 'verified' | 'cancelled' | 'completed' | 'failed' | 'refunded';
  created_at: string;
  updated_at: string;
  payment_method?: {
    name: string;
  };
}

export interface PaymentRefund {
  id: string;
  refund_number: string;
  payment_id: string;
  invoice_id: string | null;
  amount: number;
  reason: string;
  refunded_by: string | null;
  refunded_at: string;
  idempotency_key?: string | null;
  created_at: string;
}

export interface StudentAccount {
  id: string;
  student_id: string;
  academic_year_id: string;
  balance: number;
  total_fees: number;
  total_paid: number;
  status: 'active' | 'inactive' | 'graduated';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinanceOverview {
  totalInvoiced: number;
  totalPaid: number;
  totalDebt: number;
  paymentRate: number;
  totalInvoicesCount: number;
  paidInvoicesCount: number;
  pendingInvoicesCount: number;
  overdueInvoicesCount: number;
}

export interface InvoiceFilters {
  search?: string; // Student name or code
  classId?: string;
  status?: string;
  month?: string; // YYYY-MM or YYYY-MM-DD
  academicYearId?: string;
  page?: number;
  pageSize?: number;
}

export class FinanceRepository extends BaseRepository<Invoice, any, any> {
  protected readonly tableName = 'invoices';
  protected readonly primaryKey = 'id';

  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  private isMissingRpc(error: { code?: string; message?: string } | null): boolean {
    return Boolean(
      error &&
      (error.code === 'PGRST202' ||
        error.code === '42883' ||
        error.message?.includes('schema cache') ||
        error.message?.includes('does not exist'))
    );
  }

  private isValidCurrencyAmount(amount: number): boolean {
    return (
      Number.isFinite(amount) &&
      amount > 0 &&
      Math.abs(Math.round(amount * 100) - amount * 100) < 1e-6
    );
  }

  private throwRpcError(action: string, error: { code?: string; message?: string } | null): never {
    if (error?.code === '23505') {
      throw new ConflictError(
        localizeFinanceRpcMessage(error.message, `${action} conflicted with an existing record`)
      );
    }
    if (
      error?.code === 'P0001' ||
      error?.code === '23514' ||
      error?.code === '22P02' ||
      error?.code === '22003'
    ) {
      throw new ValidationError(
        localizeFinanceRpcMessage(error.message, `${action} failed validation`)
      );
    }
    throw new Error(`${action}: ${error?.message || 'No data returned'}`);
  }

  private validateAllocations(allocations: Array<{ invoice_id: string; amount: number }>): number {
    const seen = new Set<string>();
    let totalCents = 0;

    for (const allocation of allocations) {
      if (!allocation.invoice_id) {
        throw new ValidationError('Allocation invoice_id is required');
      }
      if (seen.has(allocation.invoice_id)) {
        throw new ValidationError(`Duplicate invoice allocation: ${allocation.invoice_id}`);
      }
      if (!this.isValidCurrencyAmount(allocation.amount)) {
        throw new ValidationError(
          'Allocation amount must be positive with at most 2 decimal places'
        );
      }
      seen.add(allocation.invoice_id);
      totalCents += Math.round(allocation.amount * 100);
    }

    return totalCents;
  }

  /**
   * Issue one class-scoped monthly tuition invoice atomically.
   * Falls back during the migration rollout window only.
   */
  async createMonthlyTuitionInvoice(input: {
    student_id: string;
    class_id: string;
    academic_year_id: string;
    billing_period: string;
    due_date: string;
    gross_amount?: number;
    discount_amount?: number;
    description?: string;
    notes?: string | null;
  }): Promise<Invoice> {
    if (typeof (this.supabase as any).rpc === 'function') {
      const { data, error } = await this.supabase.rpc('create_monthly_tuition_invoice', {
        p_student_id: input.student_id,
        p_class_id: input.class_id,
        p_academic_year_id: input.academic_year_id,
        p_billing_period: input.billing_period,
        p_due_date: input.due_date,
        p_gross_amount: input.gross_amount ?? null,
        p_discount_amount: input.discount_amount ?? null,
        p_description: input.description ?? null,
        p_notes: input.notes ?? null,
      });

      const invoice = Array.isArray(data) ? data[0] : data;
      if (!error && invoice) {
        return invoice as Invoice;
      }
      if (!this.isMissingRpc(error)) {
        throw new Error(`Failed to create monthly tuition invoice: ${error?.message}`);
      }
    }

    if (input.gross_amount === undefined) {
      throw new Error('Monthly tuition rate is required until the finance migration is applied');
    }

    const discount = Math.max(0, input.discount_amount || 0);
    const total = Math.max(0, input.gross_amount - discount);
    return this.createInvoiceWithItems(
      {
        student_id: input.student_id,
        academic_year_id: input.academic_year_id,
        issue_date: input.billing_period,
        due_date: input.due_date,
        total_amount: total,
        notes: input.notes,
      },
      [
        {
          description: input.description || `Học phí tháng ${input.billing_period.slice(0, 7)}`,
          quantity: 1,
          unit_price: total,
        },
      ]
    );
  }

  /**
   * Get or create a student financial account for an academic year
   */
  async getOrCreateStudentAccount(
    studentId: string,
    academicYearId: string
  ): Promise<StudentAccount> {
    const { data: existing, error: fetchError } = await this.supabase
      .from('student_accounts')
      .select('*')
      .eq('student_id', studentId)
      .eq('academic_year_id', academicYearId)
      .maybeSingle();

    if (fetchError) {
      throw new Error(`Failed to fetch student account: ${fetchError.message}`);
    }

    if (existing) {
      return existing as StudentAccount;
    }

    const { data: created, error: insertError } = await this.supabase
      .from('student_accounts')
      .insert({
        student_id: studentId,
        academic_year_id: academicYearId,
        balance: 0,
        total_fees: 0,
        total_paid: 0,
        status: 'active',
      })
      .select()
      .single();

    if (insertError) {
      throw new Error(`Failed to create student account: ${insertError.message}`);
    }

    return created as StudentAccount;
  }

  /**
   * Create an invoice with items and update student account totals
   */
  async createInvoiceWithItems(
    invoiceInput: {
      student_id: string;
      academic_year_id: string;
      class_id?: string | null;
      billing_period?: string | null;
      issue_date?: string;
      due_date: string;
      total_amount: number;
      notes?: string | null;
    },
    items: Array<{
      fee_type_id?: string | null;
      description: string;
      quantity: number;
      unit_price: number;
    }>
  ): Promise<Invoice> {
    const itemsSum = items.reduce(
      (sum, item) => sum + Number(item.quantity) * Number(item.unit_price),
      0
    );
    if (Math.abs(itemsSum - Number(invoiceInput.total_amount)) > 1) {
      throw new ValidationError('Tổng tiền hóa đơn không khớp với tổng các khoản mục');
    }

    // 1. Get or create student account
    const account = await this.getOrCreateStudentAccount(
      invoiceInput.student_id,
      invoiceInput.academic_year_id
    );

    // 2. Generate invoice number
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, '0');
    const invoiceNumber = `INV-${timestamp}-${random}`;

    // 3. Create invoice
    const insertPayload: Record<string, unknown> = {
      invoice_number: invoiceNumber,
      student_id: invoiceInput.student_id,
      student_account_id: account.id,
      academic_year_id: invoiceInput.academic_year_id,
      issue_date: invoiceInput.issue_date || getCurrentDateOnly(),
      due_date: invoiceInput.due_date,
      total_amount: invoiceInput.total_amount,
      paid_amount: 0,
      status: invoiceInput.total_amount <= 0 ? 'paid' : 'pending',
      notes: invoiceInput.notes || null,
    };
    if (invoiceInput.class_id !== undefined) {
      insertPayload.class_id = invoiceInput.class_id;
    }
    if (invoiceInput.billing_period !== undefined) {
      insertPayload.billing_period = invoiceInput.billing_period;
    }

    const { data: invoice, error: invoiceError } = await this.supabase
      .from('invoices')
      .insert(insertPayload)
      .select()
      .single();

    if (invoiceError) {
      throw new Error(`Failed to create invoice: ${invoiceError.message}`);
    }

    // 4. Create items
    const invoiceItems = items.map((item) => ({
      invoice_id: invoice.id,
      fee_type_id: item.fee_type_id || null,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: item.quantity * item.unit_price,
    }));

    const { error: itemsError } = await this.supabase.from('invoice_items').insert(invoiceItems);

    if (itemsError) {
      // Clean up invoice if items fail
      await this.supabase.from('invoices').delete().eq('id', invoice.id);
      throw new Error(`Failed to create invoice items: ${itemsError.message}`);
    }

    // 5. Update student account totals
    const newTotalFees = Number(account.total_fees) + invoiceInput.total_amount;
    const newBalance = Number(account.balance) + invoiceInput.total_amount;

    const { error: accountError } = await this.supabase
      .from('student_accounts')
      .update({
        total_fees: newTotalFees,
        balance: newBalance,
      })
      .eq('id', account.id);

    if (accountError) {
      throw new Error(`Failed to update student account totals: ${accountError.message}`);
    }

    return invoice as Invoice;
  }

  /**
   * Record a payment, allocate it to an invoice, and update totals atomically
   */
  async recordInvoicePayment(paymentInput: {
    student_id: string;
    invoice_id: string;
    amount: number;
    payment_method_id: string;
    reference_number?: string | null;
    payment_date?: string;
    notes?: string | null;
    received_by?: string | null;
    idempotency_key?: string | null;
  }): Promise<Payment> {
    if (!this.isValidCurrencyAmount(paymentInput.amount)) {
      throw new ValidationError('Payment amount must be positive with at most 2 decimal places');
    }

    const { data, error } = await this.supabase.rpc('record_invoice_payment_atomic', {
      p_invoice_id: paymentInput.invoice_id,
      p_amount: paymentInput.amount,
      p_payment_method_id: paymentInput.payment_method_id,
      p_reference_number: paymentInput.reference_number || null,
      p_payment_date: paymentInput.payment_date || null,
      p_received_by: paymentInput.received_by || null,
      p_notes: paymentInput.notes || null,
      p_student_id: paymentInput.student_id,
      p_idempotency_key: paymentInput.idempotency_key?.trim() || null,
    });

    const payment = Array.isArray(data) ? data[0] : data;
    if (error || !payment) {
      this.throwRpcError('Failed to record invoice payment', error);
    }

    return payment as Payment;
  }

  async receiveStudentPayment(paymentInput: {
    student_id: string;
    amount: number;
    payment_method_id: string;
    allocations?: Array<{ invoice_id: string; amount: number }>;
    reference_number?: string | null;
    payment_date?: string;
    notes?: string | null;
    received_by?: string | null;
    idempotency_key?: string | null;
  }): Promise<Payment> {
    if (!this.isValidCurrencyAmount(paymentInput.amount)) {
      throw new ValidationError('Payment amount must be positive with at most 2 decimal places');
    }

    const allocations = paymentInput.allocations || [];
    const allocatedCents = this.validateAllocations(allocations);
    if (allocatedCents > Math.round(paymentInput.amount * 100)) {
      throw new ValidationError('Allocated amount cannot exceed payment amount');
    }

    const { data, error } = await this.supabase.rpc('record_student_payment_atomic', {
      p_student_id: paymentInput.student_id,
      p_amount: paymentInput.amount,
      p_payment_method_id: paymentInput.payment_method_id,
      p_allocations: allocations,
      p_reference_number: paymentInput.reference_number || null,
      p_payment_date: paymentInput.payment_date || null,
      p_received_by: paymentInput.received_by || null,
      p_notes: paymentInput.notes || null,
      p_idempotency_key: paymentInput.idempotency_key?.trim() || null,
    });

    const payment = Array.isArray(data) ? data[0] : data;
    if (error || !payment) {
      this.throwRpcError('Failed to record student payment', error);
    }
    return payment as Payment;
  }

  async allocateStudentPayment(
    paymentId: string,
    allocations: Array<{ invoice_id: string; amount: number }>,
    idempotencyKey?: string | null
  ): Promise<Payment> {
    if (!allocations || allocations.length === 0) {
      throw new ValidationError('At least one allocation is required');
    }
    this.validateAllocations(allocations);

    const { data, error } = await this.supabase.rpc('allocate_student_payment_atomic', {
      p_payment_id: paymentId,
      p_allocations: allocations,
      p_idempotency_key: idempotencyKey?.trim() || null,
    });
    const payment = Array.isArray(data) ? data[0] : data;
    if (error || !payment) {
      this.throwRpcError('Failed to allocate payment', error);
    }
    return payment as Payment;
  }

  async refundPayment(input: {
    payment_id: string;
    amount: number;
    reason: string;
    refunded_by?: string | null;
    idempotency_key?: string | null;
  }): Promise<PaymentRefund> {
    if (!this.isValidCurrencyAmount(input.amount)) {
      throw new ValidationError('Refund amount must be positive with at most 2 decimal places');
    }
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationError('Refund reason must contain at least 3 characters');
    }

    const { data, error } = await this.supabase.rpc('refund_payment_atomic', {
      p_payment_id: input.payment_id,
      p_amount: input.amount,
      p_reason: trimmedReason,
      p_refunded_by: input.refunded_by || null,
      p_idempotency_key: input.idempotency_key?.trim() || null,
    });

    const refund = Array.isArray(data) ? data[0] : data;
    if (error || !refund) {
      this.throwRpcError('Failed to refund payment', error);
    }
    return refund as PaymentRefund;
  }

  /**
   * Fetch invoice list with filters
   */
  async findInvoices(filters: InvoiceFilters): Promise<PaginatedResult<Invoice>> {
    const page = filters.page || 1;
    const pageSize = filters.pageSize || 25;
    const start = (page - 1) * pageSize;
    const end = start + pageSize - 1;

    let query = this.supabase.from('invoices').select(
      `
        id, invoice_number, student_id, student_account_id, academic_year_id,
        class_id, billing_period, issue_date, due_date, total_amount, paid_amount,
        status, notes, created_at, updated_at,
        student:profiles!student_id(id, full_name, student_code)
      `,
      { count: 'exact' }
    );

    if (filters.academicYearId) {
      query = query.eq('academic_year_id', filters.academicYearId);
    }
    if (filters.status) {
      query = query.eq('status', filters.status);
    }
    if (filters.month) {
      const year = Number(filters.month.slice(0, 4));
      const month = Number(filters.month.slice(5, 7));
      if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        throw new Error('Invalid invoice month filter');
      }
      const monthStart = `${year.toString().padStart(4, '0')}-${month
        .toString()
        .padStart(2, '0')}-01`;
      const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
      query = query.or(
        `and(billing_period.gte.${monthStart},billing_period.lt.${nextMonth}),and(billing_period.is.null,issue_date.gte.${monthStart},issue_date.lt.${nextMonth})`
      );
    }

    // Filter by student search (full_name, student_code, or invoice_number)
    if (filters.search) {
      const safeSearch = filters.search
        .replace(/[%_,().*\\]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (safeSearch) {
        const { data: matchingStudents, error: studentSearchError } = await this.supabase
          .from('profiles')
          .select('id')
          .eq('role', 'student')
          .or(`full_name.ilike.%${safeSearch}%,student_code.ilike.%${safeSearch}%`)
          .limit(500);

        if (studentSearchError) {
          throw new Error(`Failed to search invoice students: ${studentSearchError.message}`);
        }

        const studentIds = (matchingStudents || []).map((row) => row.id);
        if (studentIds.length > 0) {
          query = query.or(
            `invoice_number.ilike.%${safeSearch}%,student_id.in.(${studentIds.join(',')})`
          );
        } else {
          query = query.ilike('invoice_number', `%${safeSearch}%`);
        }
      }
    }

    if (filters.classId) {
      query = query.eq('class_id', filters.classId);
    }

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(start, end);

    if (error) {
      throw new Error(`Failed to fetch invoices: ${error.message}`);
    }

    return {
      data: (data || []) as unknown as Invoice[],
      total: count || 0,
      page,
      pageSize,
      totalPages: Math.ceil((count || 0) / pageSize),
    };
  }

  /**
   * Get finance dashboard statistics
   */
  async getOverviewStats(academicYearId: string): Promise<FinanceOverview> {
    if (typeof (this.supabase as any).rpc === 'function') {
      const { data, error } = await this.supabase.rpc('finance_overview_stats', {
        p_academic_year_id: academicYearId,
      });
      if (!error && data && typeof data === 'object') {
        const stats = data as Record<string, unknown>;
        return {
          totalInvoiced: Number(stats.totalInvoiced || 0),
          totalPaid: Number(stats.totalPaid || 0),
          totalDebt: Number(stats.totalDebt || 0),
          paymentRate: Number(stats.paymentRate || 0),
          totalInvoicesCount: Number(stats.totalInvoicesCount || 0),
          paidInvoicesCount: Number(stats.paidInvoicesCount || 0),
          pendingInvoicesCount: Number(stats.pendingInvoicesCount || 0),
          overdueInvoicesCount: Number(stats.overdueInvoicesCount || 0),
        };
      }
      if (error && !this.isMissingRpc(error)) {
        throw new Error(`Failed to calculate overview: ${error.message}`);
      }
    }

    // Fallback: aggregate invoice statistics across all pages (PostgREST caps single responses at 1,000 rows)
    let invoices: Array<{
      total_amount: number | string;
      paid_amount: number | string;
      status: string;
      due_date?: string | null;
    }>;
    try {
      invoices = await fetchAllPages((from, to) =>
        this.supabase
          .from('invoices')
          .select('total_amount, paid_amount, status, due_date')
          .eq('academic_year_id', academicYearId)
          .order('id', { ascending: true })
          .range(from, to)
      );
    } catch (invoiceError) {
      const message = invoiceError instanceof Error ? invoiceError.message : String(invoiceError);
      throw new Error(`Failed to calculate overview: ${message}`);
    }

    const todayIso = getCurrentDateOnly();
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalDebt = 0;
    let totalInvoicesCount = 0;
    let paidInvoicesCount = 0;
    let pendingInvoicesCount = 0;
    let overdueInvoicesCount = 0;

    invoices?.forEach((inv) => {
      if (inv.status === 'cancelled' || inv.status === 'draft' || inv.status === 'refunded') {
        return;
      }

      const totalAmount = Number(inv.total_amount || 0);
      const paidAmount = Number(inv.paid_amount || 0);
      const remaining = Math.max(0, totalAmount - paidAmount);

      totalInvoicesCount++;
      totalInvoiced += totalAmount;
      totalPaid += paidAmount;
      totalDebt += remaining;

      if (inv.status === 'paid') {
        paidInvoicesCount++;
      } else if (inv.status === 'overdue') {
        overdueInvoicesCount++;
      } else if (
        (inv.status === 'pending' || inv.status === 'partial' || inv.status === 'sent') &&
        remaining > 0
      ) {
        if (inv.due_date && inv.due_date.slice(0, 10) < todayIso) {
          overdueInvoicesCount++;
        } else {
          pendingInvoicesCount++;
        }
      }
    });

    const paymentRate = totalInvoiced > 0 ? (totalPaid / totalInvoiced) * 100 : 0;

    return {
      totalInvoiced,
      totalPaid,
      totalDebt,
      paymentRate: Math.round(paymentRate * 100) / 100,
      totalInvoicesCount,
      paidInvoicesCount,
      pendingInvoicesCount,
      overdueInvoicesCount,
    };
  }

  /**
   * Fetch payment methods lookup list
   */
  async getPaymentMethods(): Promise<Array<{ id: string; name: string; type: string }>> {
    const { data, error } = await this.supabase
      .from('payment_methods')
      .select('id, name, type')
      .eq('is_active', true);

    if (error) {
      throw new Error(`Failed to fetch payment methods: ${error.message}`);
    }

    return data || [];
  }
}
