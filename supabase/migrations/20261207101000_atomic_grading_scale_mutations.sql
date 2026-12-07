WITH ranked_default_scales AS (
  SELECT
    id,
    row_number() OVER (ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id) AS position
  FROM public.grading_scales
  WHERE is_default = TRUE
)
UPDATE public.grading_scales AS grading_scale
SET is_default = FALSE,
    updated_at = NOW()
FROM ranked_default_scales AS ranked
WHERE grading_scale.id = ranked.id
  AND ranked.position > 1;

CREATE UNIQUE INDEX IF NOT EXISTS grading_scales_one_default_idx
  ON public.grading_scales (is_default)
  WHERE is_default = TRUE;

CREATE OR REPLACE FUNCTION public.create_grading_scale_atomic(
  p_name TEXT,
  p_description TEXT,
  p_scale JSONB,
  p_is_default BOOLEAN DEFAULT FALSE,
  p_created_by UUID DEFAULT NULL
)
RETURNS public.grading_scales
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_grading_scale public.grading_scales;
BEGIN
  IF btrim(COALESCE(p_name, '')) = '' OR p_scale IS NULL THEN
    RAISE EXCEPTION 'Grading scale name and scale are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('grading_scales_default', 0));

  IF COALESCE(p_is_default, FALSE) THEN
    UPDATE public.grading_scales
    SET is_default = FALSE,
        updated_at = NOW()
    WHERE is_default = TRUE;
  END IF;

  INSERT INTO public.grading_scales (name, description, scale, is_default, created_by)
  VALUES (
    btrim(p_name),
    p_description,
    p_scale,
    COALESCE(p_is_default, FALSE),
    p_created_by
  )
  RETURNING * INTO v_grading_scale;

  RETURN v_grading_scale;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_grading_scale_atomic(
  p_id UUID,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_scale JSONB DEFAULT NULL,
  p_is_default BOOLEAN DEFAULT NULL
)
RETURNS public.grading_scales
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_existing public.grading_scales;
  v_updated public.grading_scales;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('grading_scales_default', 0));

  SELECT * INTO v_existing
  FROM public.grading_scales
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF p_name IS NOT NULL AND btrim(p_name) = '' THEN
    RAISE EXCEPTION 'Grading scale name cannot be empty';
  END IF;

  IF p_is_default IS TRUE THEN
    UPDATE public.grading_scales
    SET is_default = FALSE,
        updated_at = NOW()
    WHERE is_default = TRUE
      AND id <> p_id;
  END IF;

  UPDATE public.grading_scales
  SET name = COALESCE(NULLIF(btrim(p_name), ''), v_existing.name),
      description = COALESCE(p_description, v_existing.description),
      scale = COALESCE(p_scale, v_existing.scale),
      is_default = COALESCE(p_is_default, v_existing.is_default),
      updated_at = NOW()
  WHERE id = p_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.create_grading_scale_atomic(TEXT, TEXT, JSONB, BOOLEAN, UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_grading_scale_atomic(UUID, TEXT, TEXT, JSONB, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_grading_scale_atomic(TEXT, TEXT, JSONB, BOOLEAN, UUID)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_grading_scale_atomic(UUID, TEXT, TEXT, JSONB, BOOLEAN)
  TO service_role;
