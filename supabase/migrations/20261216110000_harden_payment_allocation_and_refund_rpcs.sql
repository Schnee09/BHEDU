-- Harden payment receipt, multi-invoice allocation, and refund RPCs:
-- 1. Add idempotency keys to payments, payment_allocations, and payment_refunds
--    to prevent duplicate submissions under retries or double-clicks.
-- 2. Account for payment_refund_allocations when computing net allocated amounts
--    in allocate_student_payment_atomic and finance_work_queue_summary.
-- 3. Enforce consistent invoice -> student_account lock ordering across
--    allocation and refund RPCs to prevent deadlocks under concurrency.
-- 4. Validate positive 2-decimal currency amounts, student ownership, and
--    payable/refundable statuses across all atomic payment RPCs.

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_idempotency_key
  ON public.payments(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.payment_allocations
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_allocations_idempotency_key
  ON public.payment_allocations(idempotency_key, invoice_id)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.payment_refunds
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_refunds_idempotency_key
  ON public.payment_refunds(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Backfill legacy single-invoice payments/refunds into allocation tables so
-- net allocation math stays consistent across old and new records.
INSERT INTO public.payment_allocations (payment_id, invoice_id, amount)
SELECT p.id, p.invoice_id, p.amount
FROM public.payments p
WHERE p.invoice_id IS NOT NULL
  AND p.status::text NOT IN ('cancelled', 'failed')
  AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations pa WHERE pa.payment_id = p.id
  );

INSERT INTO public.payment_refund_allocations (refund_id, invoice_id, amount)
SELECT pr.id, pr.invoice_id, pr.amount
FROM public.payment_refunds pr
WHERE pr.invoice_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.payment_refund_allocations pra WHERE pra.refund_id = pr.id
  );

DROP FUNCTION IF EXISTS public.allocate_student_payment_atomic(UUID, JSONB);
DROP FUNCTION IF EXISTS public.allocate_student_payment_atomic(UUID, JSONB, TEXT);

CREATE OR REPLACE FUNCTION public.allocate_student_payment_atomic(
  p_payment_id UUID,
  p_allocations JSONB,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments;
  v_invoice public.invoices;
  v_item JSONB;
  v_invoice_id UUID;
  v_raw_amount NUMERIC;
  v_amount NUMERIC(12, 2);
  v_idempotency_key TEXT;
  v_existing_allocated NUMERIC(12, 2);
  v_requested_total NUMERIC(12, 2) := 0;
  v_new_paid NUMERIC(12, 2);
  v_account_delta RECORD;
BEGIN
  IF p_allocations IS NULL
     OR jsonb_typeof(p_allocations) <> 'array'
     OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'Allocations must be a non-empty JSON array';
  END IF;

  v_idempotency_key := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NULLIF(trim(COALESCE(v_item->>'invoice_id', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Each allocation item must include a valid invoice_id';
    END IF;
    v_invoice_id := (v_item->>'invoice_id')::UUID;
    v_raw_amount := (v_item->>'amount')::NUMERIC;
    IF v_raw_amount IS NULL OR v_raw_amount <= 0 OR v_raw_amount <> round(v_raw_amount, 2) THEN
      RAISE EXCEPTION 'Allocation amount must be positive with at most 2 decimal places';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_allocations) item
    GROUP BY (item->>'invoice_id')::UUID
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Each invoice may only appear once per allocation request';
  END IF;

  IF v_idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended('allocate_idempotency:' || v_idempotency_key, 0)
    );
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment is not available for allocation';
  END IF;

  IF v_idempotency_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE idempotency_key = v_idempotency_key
  ) THEN
    IF EXISTS (
      SELECT 1
      FROM public.payment_allocations pa
      WHERE pa.idempotency_key = v_idempotency_key
        AND pa.payment_id <> v_payment.id
    ) OR EXISTS (
      (
        SELECT pa.invoice_id, pa.amount
        FROM public.payment_allocations pa
        WHERE pa.idempotency_key = v_idempotency_key
        EXCEPT
        SELECT (item->>'invoice_id')::UUID, (item->>'amount')::NUMERIC(12, 2)
        FROM jsonb_array_elements(p_allocations) item
      )
      UNION ALL
      (
        SELECT (item->>'invoice_id')::UUID, (item->>'amount')::NUMERIC(12, 2)
        FROM jsonb_array_elements(p_allocations) item
        EXCEPT
        SELECT pa.invoice_id, pa.amount
        FROM public.payment_allocations pa
        WHERE pa.idempotency_key = v_idempotency_key
      )
    ) THEN
      RAISE EXCEPTION 'Idempotency key already used with different allocation parameters';
    END IF;

    RETURN v_payment;
  END IF;

  IF v_payment.status::text IN ('cancelled', 'failed', 'refunded', 'pending') THEN
    RAISE EXCEPTION 'Payment is not available for allocation';
  END IF;

  IF v_payment.invoice_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.payment_allocations WHERE payment_id = v_payment.id
  ) THEN
    RAISE EXCEPTION 'Legacy invoice-bound payment cannot be re-allocated';
  END IF;

  SELECT GREATEST(
    0,
    COALESCE(SUM(pa.amount), 0) - COALESCE((
      SELECT SUM(pra.amount)
      FROM public.payment_refund_allocations pra
      JOIN public.payment_refunds pr ON pr.id = pra.refund_id
      WHERE pr.payment_id = v_payment.id
    ), 0)
  )
  INTO v_existing_allocated
  FROM public.payment_allocations pa
  WHERE pa.payment_id = v_payment.id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations)
  LOOP
    v_invoice_id := (v_item->>'invoice_id')::UUID;
    v_amount := (v_item->>'amount')::NUMERIC(12, 2);

    IF EXISTS (
      SELECT 1 FROM public.payment_allocations
      WHERE payment_id = v_payment.id AND invoice_id = v_invoice_id
    ) THEN
      RAISE EXCEPTION 'Payment is already allocated to invoice %', v_invoice_id;
    END IF;

    v_requested_total := v_requested_total + v_amount;
  END LOOP;

  IF v_existing_allocated + v_requested_total > v_payment.amount - COALESCE(v_payment.refunded_amount, 0) THEN
    RAISE EXCEPTION 'Allocated amount exceeds the available payment balance';
  END IF;

  -- Lock and update invoices in ascending UUID order before updating student_accounts
  -- so concurrent multi-invoice allocations and refunds cannot deadlock.
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_allocations)
    ORDER BY (value->>'invoice_id')::UUID ASC
  LOOP
    v_invoice_id := (v_item->>'invoice_id')::UUID;
    v_amount := (v_item->>'amount')::NUMERIC(12, 2);

    SELECT * INTO v_invoice
    FROM public.invoices
    WHERE id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND OR v_invoice.status::text IN ('draft', 'cancelled', 'refunded', 'paid') THEN
      RAISE EXCEPTION 'Invoice % is not payable', v_invoice_id;
    END IF;
    IF v_invoice.student_id <> v_payment.student_id THEN
      RAISE EXCEPTION 'Payment and invoice must belong to the same student';
    END IF;
    IF v_amount > v_invoice.total_amount - v_invoice.paid_amount THEN
      RAISE EXCEPTION 'Allocation exceeds invoice % outstanding balance', v_invoice_id;
    END IF;

    INSERT INTO public.payment_allocations(payment_id, invoice_id, amount, idempotency_key)
    VALUES (v_payment.id, v_invoice.id, v_amount, v_idempotency_key);

    v_new_paid := v_invoice.paid_amount + v_amount;
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        status = CASE
          WHEN v_new_paid >= total_amount THEN 'paid'::invoice_status
          ELSE 'partial'::invoice_status
        END,
        updated_at = now()
    WHERE id = v_invoice.id;
  END LOOP;

  FOR v_account_delta IN
    SELECT i.student_account_id AS account_id,
           SUM((item->>'amount')::NUMERIC(12, 2)) AS total_delta
    FROM jsonb_array_elements(p_allocations) item
    JOIN public.invoices i ON i.id = (item->>'invoice_id')::UUID
    WHERE i.student_account_id IS NOT NULL
    GROUP BY i.student_account_id
    ORDER BY i.student_account_id ASC
  LOOP
    UPDATE public.student_accounts
    SET total_paid = total_paid + v_account_delta.total_delta,
        balance = GREATEST(0, balance - v_account_delta.total_delta),
        updated_at = now()
    WHERE id = v_account_delta.account_id;
  END LOOP;

  UPDATE public.payments
  SET status = CASE
        WHEN v_existing_allocated + v_requested_total >= amount - COALESCE(refunded_amount, 0)
          THEN 'completed'::payment_status
        ELSE 'received'::payment_status
      END,
      updated_at = now()
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  RETURN v_payment;
END;
$$;

DROP FUNCTION IF EXISTS public.record_student_payment_atomic(
  UUID, NUMERIC, UUID, JSONB, TEXT, DATE, UUID, TEXT
);
DROP FUNCTION IF EXISTS public.record_student_payment_atomic(
  UUID, NUMERIC, UUID, JSONB, TEXT, DATE, UUID, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.record_student_payment_atomic(
  p_student_id UUID,
  p_amount NUMERIC,
  p_payment_method_id UUID,
  p_allocations JSONB DEFAULT '[]'::JSONB,
  p_reference_number TEXT DEFAULT NULL,
  p_payment_date DATE DEFAULT current_date,
  p_received_by UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments;
  v_amount NUMERIC(12, 2);
  v_idempotency_key TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Payment amount must be positive with at most 2 decimal places';
  END IF;
  v_amount := p_amount::NUMERIC(12, 2);

  IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' THEN
    RAISE EXCEPTION 'Allocations must be a JSON array';
  END IF;

  v_idempotency_key := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended('payment_idempotency:' || v_idempotency_key, 0)
    );

    SELECT * INTO v_payment
    FROM public.payments
    WHERE idempotency_key = v_idempotency_key;

    IF FOUND THEN
      IF v_payment.student_id <> p_student_id
         OR v_payment.amount <> v_amount
         OR v_payment.payment_method_id <> p_payment_method_id THEN
        RAISE EXCEPTION 'Idempotency key already used with different payment parameters';
      END IF;
      RETURN v_payment;
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_student_id AND role = 'student'
  ) THEN
    RAISE EXCEPTION 'Student does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.payment_methods
    WHERE id = p_payment_method_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Payment method is not active';
  END IF;

  INSERT INTO public.payments (
    receipt_number, student_id, invoice_id, payment_method_id, amount,
    reference_number, payment_date, received_by, notes, status, idempotency_key
  )
  VALUES (
    'BH-PT-' || to_char(COALESCE(p_payment_date, current_date), 'YYYY') || '-' ||
      lpad(nextval('public.finance_receipt_number_seq')::text, 6, '0'),
    p_student_id, NULL, p_payment_method_id, v_amount, p_reference_number,
    COALESCE(p_payment_date, current_date), p_received_by, p_notes, 'received', v_idempotency_key
  )
  RETURNING * INTO v_payment;

  IF jsonb_array_length(p_allocations) > 0 THEN
    SELECT * INTO v_payment
    FROM public.allocate_student_payment_atomic(v_payment.id, p_allocations, NULL);
  END IF;

  RETURN v_payment;
END;
$$;

DROP FUNCTION IF EXISTS public.record_invoice_payment_atomic(
  UUID, NUMERIC, UUID, TEXT, DATE, UUID, TEXT
);
DROP FUNCTION IF EXISTS public.record_invoice_payment_atomic(
  UUID, NUMERIC, UUID, TEXT, DATE, UUID, TEXT, UUID, TEXT
);

CREATE OR REPLACE FUNCTION public.record_invoice_payment_atomic(
  p_invoice_id UUID,
  p_amount NUMERIC,
  p_payment_method_id UUID,
  p_reference_number TEXT DEFAULT NULL,
  p_payment_date DATE DEFAULT current_date,
  p_received_by UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_student_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invoice public.invoices;
  v_payment public.payments;
  v_amount NUMERIC(12, 2);
  v_new_paid NUMERIC(12, 2);
  v_idempotency_key TEXT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Payment amount must be positive with at most 2 decimal places';
  END IF;
  v_amount := p_amount::NUMERIC(12, 2);

  v_idempotency_key := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended('payment_idempotency:' || v_idempotency_key, 0)
    );

    SELECT * INTO v_payment
    FROM public.payments
    WHERE idempotency_key = v_idempotency_key;

    IF FOUND THEN
      IF v_payment.invoice_id IS DISTINCT FROM p_invoice_id
         OR v_payment.amount <> v_amount
         OR v_payment.payment_method_id <> p_payment_method_id
         OR (p_student_id IS NOT NULL AND v_payment.student_id <> p_student_id) THEN
        RAISE EXCEPTION 'Idempotency key already used with different payment parameters';
      END IF;
      RETURN v_payment;
    END IF;
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND OR v_invoice.status::text IN ('draft', 'cancelled', 'refunded', 'paid') THEN
    RAISE EXCEPTION 'Invoice is not payable';
  END IF;

  IF p_student_id IS NOT NULL AND v_invoice.student_id <> p_student_id THEN
    RAISE EXCEPTION 'Payment and invoice must belong to the same student';
  END IF;

  IF v_amount > (v_invoice.total_amount - v_invoice.paid_amount) THEN
    RAISE EXCEPTION 'Payment amount exceeds the outstanding balance';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.payment_methods
    WHERE id = p_payment_method_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Payment method is not active';
  END IF;

  INSERT INTO public.payments (
    receipt_number,
    student_id,
    invoice_id,
    payment_method_id,
    amount,
    reference_number,
    payment_date,
    received_by,
    notes,
    status,
    idempotency_key
  )
  VALUES (
    'BH-PT-' || to_char(COALESCE(p_payment_date, current_date), 'YYYY') || '-' ||
      lpad(nextval('public.finance_receipt_number_seq')::text, 6, '0'),
    v_invoice.student_id,
    v_invoice.id,
    p_payment_method_id,
    v_amount,
    p_reference_number,
    COALESCE(p_payment_date, current_date),
    p_received_by,
    p_notes,
    'completed',
    v_idempotency_key
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.payment_allocations(payment_id, invoice_id, amount)
  VALUES (v_payment.id, v_invoice.id, v_amount);

  v_new_paid := v_invoice.paid_amount + v_amount;

  UPDATE public.invoices
  SET paid_amount = v_new_paid,
      status = CASE
        WHEN v_new_paid >= total_amount THEN 'paid'::invoice_status
        ELSE 'partial'::invoice_status
      END,
      updated_at = now()
  WHERE id = v_invoice.id;

  IF v_invoice.student_account_id IS NOT NULL THEN
    UPDATE public.student_accounts
    SET total_paid = total_paid + v_amount,
        balance = GREATEST(0, balance - v_amount),
        updated_at = now()
    WHERE id = v_invoice.student_account_id;
  END IF;

  RETURN v_payment;
END;
$$;

DROP FUNCTION IF EXISTS public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID);
DROP FUNCTION IF EXISTS public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.refund_payment_atomic(
  p_payment_id UUID,
  p_amount NUMERIC,
  p_reason TEXT,
  p_refunded_by UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payment_refunds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments;
  v_refund public.payment_refunds;
  v_invoice public.invoices;
  v_amount NUMERIC(12, 2);
  v_idempotency_key TEXT;
  v_refundable NUMERIC(12, 2);
  v_allocated NUMERIC(12, 2);
  v_unallocated NUMERIC(12, 2);
  v_to_reverse NUMERIC(12, 2);
  v_total_reversed NUMERIC(12, 2) := 0;
  v_reverse NUMERIC(12, 2);
  v_row RECORD;
  v_reversals JSONB := '[]'::JSONB;
  v_item JSONB;
  v_new_paid NUMERIC(12, 2);
  v_new_refunded NUMERIC(12, 2);
  v_account_delta RECORD;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount <> round(p_amount, 2) THEN
    RAISE EXCEPTION 'Refund amount must be positive with at most 2 decimal places';
  END IF;
  v_amount := p_amount::NUMERIC(12, 2);

  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Refund reason is required';
  END IF;

  v_idempotency_key := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_idempotency_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended('refund_idempotency:' || v_idempotency_key, 0)
    );
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment is not refundable';
  END IF;

  IF v_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_refund
    FROM public.payment_refunds
    WHERE idempotency_key = v_idempotency_key;

    IF FOUND THEN
      IF v_refund.payment_id <> p_payment_id OR v_refund.amount <> v_amount THEN
        RAISE EXCEPTION 'Idempotency key already used with different refund parameters';
      END IF;
      RETURN v_refund;
    END IF;
  END IF;

  IF v_payment.status::text IN ('cancelled', 'failed', 'pending', 'refunded') THEN
    RAISE EXCEPTION 'Payment is not refundable';
  END IF;

  v_refundable := v_payment.amount - COALESCE(v_payment.refunded_amount, 0);
  IF v_amount > v_refundable THEN
    RAISE EXCEPTION 'Refund amount exceeds the refundable balance';
  END IF;

  SELECT GREATEST(
    0,
    COALESCE(SUM(pa.amount), 0) - COALESCE((
      SELECT SUM(pra.amount)
      FROM public.payment_refund_allocations pra
      JOIN public.payment_refunds pr ON pr.id = pra.refund_id
      WHERE pr.payment_id = v_payment.id
    ), 0)
  )
  INTO v_allocated
  FROM public.payment_allocations pa
  WHERE pa.payment_id = v_payment.id;

  v_unallocated := GREATEST(0, v_refundable - v_allocated);
  v_to_reverse := GREATEST(0, v_amount - v_unallocated);
  v_total_reversed := v_to_reverse;

  INSERT INTO public.payment_refunds(
    refund_number, payment_id, invoice_id, amount, reason, refunded_by, idempotency_key
  ) VALUES (
    'BH-HT-' || to_char(current_date, 'YYYY') || '-' ||
      lpad(nextval('public.finance_refund_number_seq')::text, 6, '0'),
    v_payment.id, NULL, v_amount, trim(p_reason), p_refunded_by, v_idempotency_key
  ) RETURNING * INTO v_refund;

  -- Choose newest allocations first with deterministic invoice_id tie-breaker,
  -- then lock and mutate invoices in ascending invoice_id order to avoid deadlocks.
  FOR v_row IN
    SELECT pa.invoice_id,
      SUM(pa.amount) - COALESCE((
        SELECT SUM(pra.amount)
        FROM public.payment_refund_allocations pra
        JOIN public.payment_refunds pr ON pr.id = pra.refund_id
        WHERE pr.payment_id = v_payment.id AND pra.invoice_id = pa.invoice_id
      ), 0) AS available
    FROM public.payment_allocations pa
    WHERE pa.payment_id = v_payment.id
    GROUP BY pa.invoice_id
    ORDER BY MAX(pa.created_at) DESC, pa.invoice_id ASC
  LOOP
    EXIT WHEN v_to_reverse <= 0;
    v_reverse := LEAST(v_to_reverse, v_row.available);
    CONTINUE WHEN v_reverse <= 0;
    v_reversals := v_reversals || jsonb_build_array(
      jsonb_build_object('invoice_id', v_row.invoice_id, 'amount', v_reverse)
    );
    v_to_reverse := v_to_reverse - v_reverse;
  END LOOP;

  IF v_to_reverse > 0 THEN
    RAISE EXCEPTION 'Refund cannot be matched to allocations';
  END IF;

  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(v_reversals)
    ORDER BY (value->>'invoice_id')::UUID ASC
  LOOP
    v_reverse := (v_item->>'amount')::NUMERIC(12, 2);

    SELECT * INTO v_invoice
    FROM public.invoices
    WHERE id = (v_item->>'invoice_id')::UUID
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice does not exist';
    END IF;

    INSERT INTO public.payment_refund_allocations(refund_id, invoice_id, amount)
    VALUES (v_refund.id, v_invoice.id, v_reverse);

    v_new_paid := GREATEST(0, v_invoice.paid_amount - v_reverse);
    UPDATE public.invoices
    SET paid_amount = v_new_paid,
        status = CASE
          WHEN status = 'cancelled'::invoice_status THEN 'cancelled'::invoice_status
          WHEN v_new_paid <= 0 THEN 'pending'::invoice_status
          WHEN v_new_paid < total_amount THEN 'partial'::invoice_status
          ELSE 'paid'::invoice_status
        END,
        updated_at = now()
    WHERE id = v_invoice.id;
  END LOOP;

  FOR v_account_delta IN
    SELECT i.student_account_id AS account_id,
           SUM((item->>'amount')::NUMERIC(12, 2)) AS total_delta
    FROM jsonb_array_elements(v_reversals) item
    JOIN public.invoices i ON i.id = (item->>'invoice_id')::UUID
    WHERE i.student_account_id IS NOT NULL
    GROUP BY i.student_account_id
    ORDER BY i.student_account_id ASC
  LOOP
    UPDATE public.student_accounts
    SET total_paid = GREATEST(0, total_paid - v_account_delta.total_delta),
        balance = balance + v_account_delta.total_delta,
        updated_at = now()
    WHERE id = v_account_delta.account_id;
  END LOOP;

  v_new_refunded := COALESCE(v_payment.refunded_amount, 0) + v_amount;

  UPDATE public.payments
  SET refunded_amount = v_new_refunded,
      status = CASE
        WHEN v_new_refunded >= amount THEN 'refunded'::payment_status
        WHEN GREATEST(0, v_allocated - v_total_reversed) >= amount - v_new_refunded
          THEN 'completed'::payment_status
        ELSE status
      END,
      updated_at = now()
  WHERE id = v_payment.id;

  RETURN v_refund;
END;
$$;

CREATE OR REPLACE FUNCTION public.finance_work_queue_summary(
  p_academic_year_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH refund_totals AS (
    SELECT pr.payment_id, COALESCE(SUM(pra.amount), 0) AS reversed
    FROM public.payment_refund_allocations pra
    JOIN public.payment_refunds pr ON pr.id = pra.refund_id
    GROUP BY pr.payment_id
  ), allocation_totals AS (
    SELECT
      pa.payment_id,
      GREATEST(0, COALESCE(SUM(pa.amount), 0) - COALESCE(rt.reversed, 0)) AS allocated
    FROM public.payment_allocations pa
    LEFT JOIN refund_totals rt ON rt.payment_id = pa.payment_id
    GROUP BY pa.payment_id, rt.reversed
  ), unallocated AS (
    SELECT
      COUNT(*)::INTEGER AS item_count,
      COALESCE(SUM(
        p.amount - COALESCE(p.refunded_amount, 0) - COALESCE(a.allocated, 0)
      ), 0) AS total_amount
    FROM public.payments p
    LEFT JOIN allocation_totals a ON a.payment_id = p.id
    WHERE p.status::TEXT NOT IN ('cancelled', 'failed', 'refunded', 'pending')
      AND p.amount - COALESCE(p.refunded_amount, 0) - COALESCE(a.allocated, 0) > 0
  ), overdue AS (
    SELECT
      COUNT(*)::INTEGER AS item_count,
      COALESCE(SUM(total_amount - paid_amount), 0) AS total_amount
    FROM public.invoices
    WHERE status::TEXT IN ('pending', 'partial', 'sent', 'overdue')
      AND due_date < current_date
      AND total_amount > paid_amount
      AND (p_academic_year_id IS NULL OR academic_year_id = p_academic_year_id)
  ), statements AS (
    SELECT
      COUNT(*) FILTER (
        WHERE direction = 'credit' AND match_status IN ('unmatched', 'suggested')
      )::INTEGER AS unmatched_count,
      COUNT(*) FILTER (WHERE match_status = 'needs_review')::INTEGER AS review_count
    FROM public.bank_statement_transactions
  ), failed_imports AS (
    SELECT COUNT(*)::INTEGER AS item_count
    FROM public.bank_statement_batches
    WHERE status = 'failed'
  )
  SELECT jsonb_build_object(
    'bankTransactions', statements.unmatched_count,
    'bankNeedsReview', statements.review_count,
    'unallocatedPayments', unallocated.item_count,
    'unallocatedAmount', unallocated.total_amount,
    'overdueInvoices', overdue.item_count,
    'overdueAmount', overdue.total_amount,
    'failedImports', failed_imports.item_count,
    'totalTasks', statements.unmatched_count + statements.review_count +
      unallocated.item_count + overdue.item_count + failed_imports.item_count
  )
  FROM statements, unallocated, overdue, failed_imports;
$$;

REVOKE ALL ON FUNCTION public.allocate_student_payment_atomic(UUID, JSONB, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allocate_student_payment_atomic(UUID, JSONB, TEXT)
  TO service_role;

REVOKE ALL ON FUNCTION public.record_student_payment_atomic(
  UUID, NUMERIC, UUID, JSONB, TEXT, DATE, UUID, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_student_payment_atomic(
  UUID, NUMERIC, UUID, JSONB, TEXT, DATE, UUID, TEXT, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.record_invoice_payment_atomic(
  UUID, NUMERIC, UUID, TEXT, DATE, UUID, TEXT, UUID, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_invoice_payment_atomic(
  UUID, NUMERIC, UUID, TEXT, DATE, UUID, TEXT, UUID, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID, TEXT)
  TO service_role;

REVOKE ALL ON FUNCTION public.finance_work_queue_summary(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finance_work_queue_summary(UUID)
  TO service_role;
