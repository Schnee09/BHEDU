CREATE OR REPLACE FUNCTION public.create_custom_role_atomic(
  p_code TEXT,
  p_name TEXT,
  p_description TEXT,
  p_color TEXT,
  p_created_by UUID,
  p_permissions TEXT[],
  p_notes TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF btrim(COALESCE(p_code, '')) = '' THEN
    RAISE EXCEPTION 'Role code is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_code, 0));

  INSERT INTO public.custom_roles (
    code, name, description, color, created_by
  )
  VALUES (
    p_code, p_name, p_description, p_color, p_created_by
  );

  DELETE FROM public.role_permission_overrides
  WHERE role = p_code;

  INSERT INTO public.role_permission_overrides (
    role, permission_code, is_denied, granted_by, notes, updated_at
  )
  SELECT p_code, permission_code, FALSE, p_created_by, p_notes, NOW()
  FROM (
    SELECT DISTINCT btrim(value) AS permission_code
    FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) AS value
    WHERE btrim(value) <> ''
  ) AS permissions;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.create_custom_role_atomic(
  TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_custom_role_atomic(
  TEXT, TEXT, TEXT, TEXT, UUID, TEXT[], TEXT
) TO service_role;
