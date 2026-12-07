CREATE OR REPLACE FUNCTION public.create_semester_atomic(
  p_name TEXT,
  p_code TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_is_active BOOLEAN DEFAULT FALSE
)
RETURNS public.semesters
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_semester public.semesters;
BEGIN
  IF btrim(COALESCE(p_name, '')) = '' OR btrim(COALESCE(p_code, '')) = '' THEN
    RAISE EXCEPTION 'Semester name and code are required';
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date THEN
    RAISE EXCEPTION 'Semester end date must be after its start date';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('semesters_active', 0));

  IF COALESCE(p_is_active, FALSE) THEN
    UPDATE public.semesters
    SET is_active = FALSE,
        updated_at = NOW()
    WHERE is_active = TRUE;
  END IF;

  INSERT INTO public.semesters (name, code, start_date, end_date, is_active)
  VALUES (
    btrim(p_name),
    btrim(p_code),
    p_start_date,
    p_end_date,
    COALESCE(p_is_active, FALSE)
  )
  RETURNING * INTO v_semester;

  RETURN v_semester;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_semester_atomic(
  p_id UUID,
  p_name TEXT DEFAULT NULL,
  p_code TEXT DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_is_active BOOLEAN DEFAULT NULL
)
RETURNS public.semesters
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_existing public.semesters;
  v_updated public.semesters;
  v_name TEXT;
  v_code TEXT;
  v_start_date DATE;
  v_end_date DATE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('semesters_active', 0));

  SELECT * INTO v_existing
  FROM public.semesters
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_name := COALESCE(NULLIF(btrim(p_name), ''), v_existing.name);
  v_code := COALESCE(NULLIF(btrim(p_code), ''), v_existing.code);
  v_start_date := COALESCE(p_start_date, v_existing.start_date);
  v_end_date := COALESCE(p_end_date, v_existing.end_date);

  IF v_end_date <= v_start_date THEN
    RAISE EXCEPTION 'Semester end date must be after its start date';
  END IF;

  IF p_is_active IS TRUE THEN
    UPDATE public.semesters
    SET is_active = FALSE,
        updated_at = NOW()
    WHERE is_active = TRUE
      AND id <> p_id;
  END IF;

  UPDATE public.semesters
  SET name = v_name,
      code = v_code,
      start_date = v_start_date,
      end_date = v_end_date,
      is_active = COALESCE(p_is_active, v_existing.is_active),
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_semester_atomic(TEXT, TEXT, DATE, DATE, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_semester_atomic(UUID, TEXT, TEXT, DATE, DATE, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_semester_atomic(TEXT, TEXT, DATE, DATE, BOOLEAN)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_semester_atomic(UUID, TEXT, TEXT, DATE, DATE, BOOLEAN)
  TO service_role;
