ALTER TABLE public.academic_years
  ADD COLUMN IF NOT EXISTS terms JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

WITH ranked_current_years AS (
  SELECT
    id,
    row_number() OVER (ORDER BY start_date DESC NULLS LAST, created_at DESC, id) AS position
  FROM public.academic_years
  WHERE is_current = TRUE
)
UPDATE public.academic_years AS academic_year
SET is_current = FALSE,
    updated_at = NOW()
FROM ranked_current_years AS ranked
WHERE academic_year.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS academic_years_one_current_idx
  ON public.academic_years (is_current)
  WHERE is_current = TRUE;

CREATE OR REPLACE FUNCTION public.create_academic_year_atomic(
  p_name TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_is_current BOOLEAN DEFAULT FALSE,
  p_terms JSONB DEFAULT '[]'::jsonb,
  p_created_by UUID DEFAULT NULL
)
RETURNS public.academic_years
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_year public.academic_years;
BEGIN
  IF btrim(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Academic year name is required';
  END IF;
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date THEN
    RAISE EXCEPTION 'Academic year end date must be after its start date';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('academic_years_current', 0));

  IF COALESCE(p_is_current, FALSE) THEN
    UPDATE public.academic_years
    SET is_current = FALSE,
        updated_at = NOW()
    WHERE is_current = TRUE;
  END IF;

  INSERT INTO public.academic_years (
    name,
    start_date,
    end_date,
    is_current,
    terms,
    created_by
  )
  VALUES (
    btrim(p_name),
    p_start_date,
    p_end_date,
    COALESCE(p_is_current, FALSE),
    COALESCE(p_terms, '[]'::jsonb),
    p_created_by
  )
  RETURNING * INTO v_year;

  RETURN v_year;
END;
$$;

REVOKE ALL ON FUNCTION public.create_academic_year_atomic(TEXT, DATE, DATE, BOOLEAN, JSONB, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_academic_year_atomic(TEXT, DATE, DATE, BOOLEAN, JSONB, UUID)
  TO service_role;
