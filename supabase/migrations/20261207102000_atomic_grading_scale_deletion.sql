CREATE OR REPLACE FUNCTION public.delete_grading_scale_atomic(p_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_is_default BOOLEAN;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('grading_scales_default', 0));

  SELECT is_default INTO v_is_default
  FROM public.grading_scales
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;

  IF v_is_default THEN
    RETURN 'default_protected';
  END IF;

  DELETE FROM public.grading_scales
  WHERE id = p_id;

  RETURN 'deleted';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_grading_scale_atomic(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_grading_scale_atomic(UUID)
  TO service_role;
