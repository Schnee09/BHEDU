CREATE OR REPLACE FUNCTION public.update_academic_year_atomic(
  p_id UUID,
  p_name TEXT DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_is_current BOOLEAN DEFAULT NULL,
  p_terms JSONB DEFAULT NULL
)
RETURNS public.academic_years
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_existing public.academic_years;
  v_updated public.academic_years;
  v_name TEXT;
  v_start_date DATE;
  v_end_date DATE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('academic_years_current', 0));

  SELECT *
  INTO v_existing
  FROM public.academic_years
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_name := COALESCE(NULLIF(btrim(p_name), ''), v_existing.name);
  v_start_date := COALESCE(p_start_date, v_existing.start_date);
  v_end_date := COALESCE(p_end_date, v_existing.end_date);

  IF v_end_date IS NULL OR v_start_date IS NULL OR v_end_date <= v_start_date THEN
    RAISE EXCEPTION 'Academic year end date must be after its start date';
  END IF;

  IF p_is_current IS TRUE THEN
    UPDATE public.academic_years
    SET is_current = FALSE,
        updated_at = NOW()
    WHERE is_current = TRUE
      AND id <> p_id;
  END IF;

  UPDATE public.academic_years
  SET name = v_name,
      start_date = v_start_date,
      end_date = v_end_date,
      is_current = COALESCE(p_is_current, v_existing.is_current),
      terms = COALESCE(p_terms, v_existing.terms),
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_academic_year_atomic(UUID, TEXT, DATE, DATE, BOOLEAN, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_academic_year_atomic(UUID, TEXT, DATE, DATE, BOOLEAN, JSONB)
  TO service_role;
