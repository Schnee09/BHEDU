WITH ranked_active_semesters AS (
  SELECT
    id,
    row_number() OVER (ORDER BY start_date DESC, created_at DESC, id) AS position
  FROM public.semesters
  WHERE is_active = TRUE
)
UPDATE public.semesters AS semester
SET is_active = FALSE,
    updated_at = NOW()
FROM ranked_active_semesters AS ranked
WHERE semester.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS semesters_one_active_idx
  ON public.semesters (is_active)
  WHERE is_active = TRUE;

CREATE OR REPLACE FUNCTION public.activate_semester_atomic(p_id UUID)
RETURNS public.semesters
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_target public.semesters;
  v_activated public.semesters;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('semesters_active', 0));

  SELECT *
  INTO v_target
  FROM public.semesters
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.semesters
  SET is_active = FALSE,
      updated_at = NOW()
  WHERE is_active = TRUE
    AND id <> p_id;

  UPDATE public.semesters
  SET is_active = TRUE,
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_activated;

  RETURN v_activated;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_semester_atomic(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_semester_atomic(UUID)
  TO service_role;
