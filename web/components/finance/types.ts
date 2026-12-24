export interface AcademicYear {
  id: string;
  name: string;
  is_current: boolean;
}

export interface ClassOption {
  id: string;
  name: string;
}

export interface PaymentMethodOption {
  id: string;
  name: string;
  type: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  total_amount: number;
  paid_amount: number;
  status: string;
  notes: string | null;
  student: {
    id: string;
    full_name: string;
    student_code: string;
  };
}

export interface OverviewStats {
  totalInvoiced: number;
  totalPaid: number;
  totalDebt: number;
  paymentRate: number;
  totalInvoicesCount: number;
  paidInvoicesCount: number;
  pendingInvoicesCount: number;
  overdueInvoicesCount: number;
}

export interface PaymentRecord {
  id: string;
  receipt_number: string | null;
  amount: number;
  refunded_amount: number;
  payment_date: string;
  status: string;
  reference_number: string | null;
  student: { id: string; full_name: string; student_code: string | null };
  payment_method: { id: string; name: string; type: string } | null;
  invoice: { id: string; invoice_number: string; total_amount: number } | null;
  allocations: Array<{
    id: string;
    amount: number;
    invoice: { id: string; invoice_number: string } | null;
  }>;
  refunds: Array<{ id: string; refund_number: string; amount: number; reason: string }>;
}

export interface PaginationMeta {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
