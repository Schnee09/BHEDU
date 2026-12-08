CREATE OR REPLACE FUNCTION public.delete_custom_role_atomic(p_role TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_role_exists BOOLEAN;
BEGIN
  IF btrim(COALESCE(p_role, '')) = '' THEN
    RAISE EXCEPTION 'Role code is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_role, 0));

  SELECT TRUE
  INTO v_role_exists
  FROM public.custom_roles
  WHERE code = p_role
  FOR UPDATE;

  IF NOT COALESCE(v_role_exists, FALSE) THEN
    RETURN FALSE;
  END IF;

  DELETE FROM public.role_permission_overrides
  WHERE role = p_role;

  DELETE FROM public.custom_roles
  WHERE code = p_role;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_custom_role_atomic(TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_custom_role_atomic(TEXT)
  TO service_role;
