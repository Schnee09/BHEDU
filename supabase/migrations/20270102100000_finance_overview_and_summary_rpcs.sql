-- Fast SQL aggregation RPCs for finance overview & class/teacher revenue reports.
-- Eliminates multi-page PostgREST fetches and Node-side aggregation on large invoice sets.

CREATE OR REPLACE FUNCTION public.finance_overview_stats(
  p_academic_year_id UUID
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH today AS (
    SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS d
  ),
  agg AS (
    SELECT
      COALESCE(SUM(i.total_amount), 0) AS total_invoiced,
      COALESCE(SUM(i.paid_amount), 0) AS total_paid,
      COALESCE(SUM(GREATEST(0, i.total_amount - i.paid_amount)), 0) AS total_debt,
      COUNT(*) AS total_invoices_count,
      COUNT(*) FILTER (WHERE i.status::text = 'paid') AS paid_invoices_count,
      COUNT(*) FILTER (
        WHERE i.status::text = 'overdue'
          OR (
            i.status::text IN ('pending', 'partial', 'sent')
            AND (i.total_amount - i.paid_amount) > 0
            AND i.due_date IS NOT NULL
            AND i.due_date < (SELECT d FROM today)
          )
      ) AS overdue_invoices_count,
      COUNT(*) FILTER (
        WHERE i.status::text IN ('pending', 'partial', 'sent')
          AND (i.total_amount - i.paid_amount) > 0
          AND (i.due_date IS NULL OR i.due_date >= (SELECT d FROM today))
      ) AS pending_invoices_count
    FROM public.invoices i
    WHERE i.academic_year_id = p_academic_year_id
      AND i.status::text NOT IN ('cancelled', 'draft', 'refunded')
  )
  SELECT jsonb_build_object(
    'totalInvoiced', agg.total_invoiced,
    'totalPaid', agg.total_paid,
    'totalDebt', agg.total_debt,
    'paymentRate', CASE
      WHEN agg.total_invoiced > 0
        THEN ROUND((agg.total_paid / agg.total_invoiced) * 100, 2)
      ELSE 0
    END,
    'totalInvoicesCount', agg.total_invoices_count,
    'paidInvoicesCount', agg.paid_invoices_count,
    'pendingInvoicesCount', agg.pending_invoices_count,
    'overdueInvoicesCount', agg.overdue_invoices_count
  )
  FROM agg;
$$;

CREATE OR REPLACE FUNCTION public.finance_class_revenue_summary(
  p_academic_year_id UUID,
  p_month_start DATE DEFAULT NULL,
  p_month_end DATE DEFAULT NULL
)
RETURNS TABLE (
  class_id UUID,
  invoice_count BIGINT,
  paid_count BIGINT,
  total_invoiced NUMERIC,
  total_paid NUMERIC,
  total_debt NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    i.class_id,
    COUNT(*) AS invoice_count,
    COUNT(*) FILTER (
      WHERE i.status::text = 'paid' OR GREATEST(0, i.total_amount - i.paid_amount) = 0
    ) AS paid_count,
    COALESCE(SUM(i.total_amount), 0) AS total_invoiced,
    COALESCE(SUM(i.paid_amount), 0) AS total_paid,
    COALESCE(SUM(GREATEST(0, i.total_amount - i.paid_amount)), 0) AS total_debt
  FROM public.invoices i
  WHERE i.academic_year_id = p_academic_year_id
    AND i.status::text <> 'cancelled'
    AND (p_month_start IS NULL OR i.issue_date >= p_month_start)
    AND (p_month_end IS NULL OR i.issue_date <= p_month_end)
  GROUP BY i.class_id;
$$;

REVOKE ALL ON FUNCTION public.finance_overview_stats(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_overview_stats(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.finance_class_revenue_summary(UUID, DATE, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_class_revenue_summary(UUID, DATE, DATE) TO service_role;
