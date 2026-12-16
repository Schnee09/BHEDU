-- Keep semester activation atomic while avoiding an unused row variable.
CREATE OR REPLACE FUNCTION public.activate_semester_atomic(p_id UUID)
RETURNS public.semesters
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_activated public.semesters;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('semesters_active', 0));

  PERFORM 1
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
