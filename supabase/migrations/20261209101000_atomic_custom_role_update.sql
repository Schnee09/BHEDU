CREATE OR REPLACE FUNCTION public.update_custom_role_atomic(
  p_role TEXT,
  p_granted_by UUID,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL,
  p_permissions TEXT[] DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_role_updated BOOLEAN;
BEGIN
  IF btrim(COALESCE(p_role, '')) = '' THEN
    RAISE EXCEPTION 'Role code is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_role, 0));

  UPDATE public.custom_roles
  SET
    name = COALESCE(p_name, name),
    description = COALESCE(p_description, description),
    color = COALESCE(p_color, color)
  WHERE code = p_role
  RETURNING TRUE INTO v_role_updated;

  IF NOT COALESCE(v_role_updated, FALSE) THEN
    RETURN FALSE;
  END IF;

  IF p_permissions IS NOT NULL THEN
    PERFORM public.sync_role_permissions_atomic(
      p_role,
      p_permissions,
      p_granted_by,
      p_notes
    );
  END IF;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.update_custom_role_atomic(
  TEXT, UUID, TEXT, TEXT, TEXT, TEXT[], TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_custom_role_atomic(
  TEXT, UUID, TEXT, TEXT, TEXT, TEXT[], TEXT
) TO service_role;
