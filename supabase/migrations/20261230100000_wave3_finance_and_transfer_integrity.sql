-- Wave 3: Finance & class-transfer integrity
-- 1. Auto-mark 0 VND (100% discounted) monthly tuition invoices as 'paid' and use Vietnam date for issue_date.
-- 2. Avoid same-day enrollment overlap in transfer_student_atomic and carry over active student_tuition_discounts.

CREATE OR REPLACE FUNCTION public.create_monthly_tuition_invoice(
  p_student_id UUID,
  p_class_id UUID,
  p_academic_year_id UUID,
  p_billing_period DATE,
  p_due_date DATE,
  p_gross_amount NUMERIC DEFAULT NULL,
  p_discount_amount NUMERIC DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period DATE := date_trunc('month', p_billing_period)::date;
  v_period_end DATE := (date_trunc('month', p_billing_period) + interval '1 month - 1 day')::date;
  v_today DATE := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_gross NUMERIC(12, 2);
  v_discount NUMERIC(12, 2);
  v_net NUMERIC(12, 2);
  v_account public.student_accounts;
  v_invoice public.invoices;
  v_discount_rule public.student_tuition_discounts;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_student_id::text || ':' || p_class_id::text || ':' || v_period::text, 0)
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.enrollments e
    WHERE e.student_id = p_student_id
      AND e.class_id = p_class_id
      AND e.deleted_at IS NULL
      AND e.enrollment_date <= v_period_end
      AND (e.end_date IS NULL OR e.end_date >= v_period)
  ) THEN
    RAISE EXCEPTION 'Student enrollment does not overlap the billing period';
  END IF;

  SELECT i.* INTO v_invoice
  FROM public.invoices i
  WHERE i.student_id = p_student_id
    AND i.class_id = p_class_id
    AND i.billing_period = v_period
    AND i.status <> 'cancelled'
  ORDER BY i.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_invoice;
  END IF;

  IF p_gross_amount IS NULL THEN
    SELECT r.monthly_amount INTO v_gross
    FROM public.class_tuition_rates r
    WHERE r.class_id = p_class_id
      AND r.academic_year_id = p_academic_year_id
      AND r.is_active = true
      AND r.effective_from <= v_period_end
      AND (r.effective_to IS NULL OR r.effective_to >= v_period)
    ORDER BY r.effective_from DESC
    LIMIT 1;
  ELSE
    v_gross := p_gross_amount;
  END IF;

  IF v_gross IS NULL OR v_gross < 0 THEN
    RAISE EXCEPTION 'No valid monthly tuition rate is configured';
  END IF;

  IF p_discount_amount IS NULL THEN
    SELECT d.* INTO v_discount_rule
    FROM public.student_tuition_discounts d
    WHERE d.student_id = p_student_id
      AND d.class_id = p_class_id
      AND d.academic_year_id = p_academic_year_id
      AND d.is_active = true
      AND d.effective_from <= v_period_end
      AND (d.effective_to IS NULL OR d.effective_to >= v_period)
    ORDER BY d.effective_from DESC
    LIMIT 1;

    v_discount := CASE v_discount_rule.discount_type
      WHEN 'percentage' THEN round(v_gross * v_discount_rule.discount_value / 100, 2)
      WHEN 'fixed' THEN v_discount_rule.discount_value
      ELSE 0
    END;
  ELSE
    v_discount := p_discount_amount;
  END IF;

  v_discount := LEAST(v_gross, GREATEST(COALESCE(v_discount, 0), 0));
  v_net := GREATEST(0, v_gross - v_discount);

  INSERT INTO public.student_accounts (
    student_id, academic_year_id, balance, total_fees, total_paid, status
  )
  VALUES (p_student_id, p_academic_year_id, 0, 0, 0, 'active')
  ON CONFLICT (student_id, academic_year_id) DO NOTHING;

  SELECT * INTO v_account
  FROM public.student_accounts
  WHERE student_id = p_student_id
    AND academic_year_id = p_academic_year_id
  FOR UPDATE;

  INSERT INTO public.invoices (
    invoice_number,
    student_id,
    student_account_id,
    academic_year_id,
    class_id,
    billing_period,
    issue_date,
    due_date,
    gross_amount,
    discount_amount,
    tuition_discount_id,
    total_amount,
    paid_amount,
    status,
    notes
  )
  VALUES (
    'BH-HD-' || to_char(v_today, 'YYYY') || '-' ||
      lpad(nextval('public.finance_invoice_number_seq')::text, 6, '0'),
    p_student_id,
    v_account.id,
    p_academic_year_id,
    p_class_id,
    v_period,
    v_today,
    p_due_date,
    v_gross,
    v_discount,
    v_discount_rule.id,
    v_net,
    0,
    CASE WHEN v_net <= 0 THEN 'paid' ELSE 'pending' END,
    p_notes
  )
  RETURNING * INTO v_invoice;

  INSERT INTO public.invoice_items (
    invoice_id, description, quantity, unit_price, total_price
  )
  VALUES (
    v_invoice.id,
    COALESCE(p_description, 'Học phí tháng ' || to_char(v_period, 'MM/YYYY')),
    1,
    v_gross,
    v_gross
  );

  IF v_discount > 0 THEN
    INSERT INTO public.invoice_items (
      invoice_id, description, quantity, unit_price, total_price
    )
    VALUES (v_invoice.id, 'Giảm học phí', 1, -v_discount, -v_discount);
  END IF;

  UPDATE public.student_accounts
  SET total_fees = total_fees + v_invoice.total_amount,
      balance = balance + v_invoice.total_amount,
      updated_at = now()
  WHERE id = v_account.id;

  RETURN v_invoice;
END;
$$;

REVOKE ALL ON FUNCTION public.create_monthly_tuition_invoice(
  UUID, UUID, UUID, DATE, DATE, NUMERIC, NUMERIC, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_monthly_tuition_invoice(
  UUID, UUID, UUID, DATE, DATE, NUMERIC, NUMERIC, TEXT, TEXT
) TO service_role;

CREATE OR REPLACE FUNCTION public.transfer_student_atomic(
  p_enrollment_id UUID,
  p_to_class_id UUID,
  p_effective_date DATE,
  p_reason TEXT,
  p_actor_id UUID DEFAULT NULL
)
RETURNS public.enrollments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source public.enrollments;
  v_target public.enrollments;
  v_old_end_date DATE;
  v_discount public.student_tuition_discounts;
BEGIN
  IF NULLIF(btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A transfer reason is required';
  END IF;

  SELECT * INTO v_source
  FROM public.enrollments
  WHERE id = p_enrollment_id AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source enrollment not found';
  END IF;
  IF v_source.status <> 'enrolled' THEN
    RAISE EXCEPTION 'Only active enrollments can be transferred';
  END IF;
  IF v_source.class_id = p_to_class_id THEN
    RAISE EXCEPTION 'Source and destination classes must differ';
  END IF;
  IF p_effective_date < v_source.enrollment_date THEN
    RAISE EXCEPTION 'Transfer date cannot precede enrollment date';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.classes
    WHERE id = p_to_class_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Destination class not found or inactive';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.enrollments
    WHERE student_id = v_source.student_id
      AND class_id = p_to_class_id
      AND status = 'enrolled'
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Student is already enrolled in the destination class';
  END IF;

  v_old_end_date := CASE
    WHEN p_effective_date > v_source.enrollment_date THEN (p_effective_date - 1)
    ELSE p_effective_date
  END;

  UPDATE public.enrollments
  SET status = 'transferred',
      end_date = v_old_end_date,
      status_reason = btrim(p_reason),
      ended_at = now(),
      ended_by = p_actor_id,
      updated_by = p_actor_id,
      updated_at = now()
  WHERE id = v_source.id;

  INSERT INTO public.enrollments (
    student_id, class_id, enrollment_date, status, notes,
    previous_enrollment_id, created_by, updated_by
  ) VALUES (
    v_source.student_id, p_to_class_id, p_effective_date, 'enrolled',
    'Transferred: ' || btrim(p_reason), v_source.id, p_actor_id, p_actor_id
  )
  RETURNING * INTO v_target;

  -- Close active source-class discounts cleanly and carry them to destination class
  FOR v_discount IN
    SELECT *
    FROM public.student_tuition_discounts
    WHERE student_id = v_source.student_id
      AND class_id = v_source.class_id
      AND is_active = true
      AND (effective_to IS NULL OR effective_to >= p_effective_date)
    FOR UPDATE
  LOOP
    UPDATE public.student_tuition_discounts
    SET effective_to = GREATEST(effective_from, v_old_end_date),
        updated_at = now()
    WHERE id = v_discount.id;

    IF NOT EXISTS (
      SELECT 1
      FROM public.student_tuition_discounts d
      WHERE d.student_id = v_source.student_id
        AND d.class_id = p_to_class_id
        AND d.academic_year_id = v_discount.academic_year_id
        AND d.is_active = true
        AND d.effective_from <= COALESCE(v_discount.effective_to, '9999-12-31'::date)
        AND (d.effective_to IS NULL OR d.effective_to >= GREATEST(v_discount.effective_from, p_effective_date))
    ) THEN
      INSERT INTO public.student_tuition_discounts (
        student_id,
        class_id,
        academic_year_id,
        discount_type,
        discount_value,
        effective_from,
        effective_to,
        reason,
        is_active,
        created_by
      )
      VALUES (
        v_source.student_id,
        p_to_class_id,
        v_discount.academic_year_id,
        v_discount.discount_type,
        v_discount.discount_value,
        GREATEST(v_discount.effective_from, p_effective_date),
        v_discount.effective_to,
        'Chuyển lớp: ' || COALESCE(NULLIF(btrim(v_discount.reason), ''), btrim(p_reason)),
        true,
        p_actor_id
      )
      ON CONFLICT (student_id, class_id, academic_year_id, effective_from) DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO public.enrollment_events (
    enrollment_id, event_type, effective_date, reason,
    related_enrollment_id, actor_id
  ) VALUES
    (v_source.id, 'transferred', p_effective_date, btrim(p_reason), v_target.id, p_actor_id),
    (v_target.id, 'enrolled', p_effective_date, btrim(p_reason), v_source.id, p_actor_id);

  RETURN v_target;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_student_atomic(UUID, UUID, DATE, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_student_atomic(UUID, UUID, DATE, TEXT, UUID) TO service_role;
