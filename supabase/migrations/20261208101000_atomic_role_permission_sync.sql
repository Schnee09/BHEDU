CREATE OR REPLACE FUNCTION public.sync_role_permissions_atomic(
  p_role TEXT,
  p_permissions TEXT[],
  p_granted_by UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_inserted INTEGER := 0;
BEGIN
  IF btrim(COALESCE(p_role, '')) = '' THEN
    RAISE EXCEPTION 'Role code is required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_role, 0));

  DELETE FROM public.role_permission_overrides
  WHERE role = p_role;

  INSERT INTO public.role_permission_overrides (
    role, permission_code, is_denied, granted_by, notes, updated_at
  )
  SELECT p_role, permission_code, FALSE, p_granted_by, p_notes, NOW()
  FROM (
    SELECT DISTINCT btrim(value) AS permission_code
    FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) AS value
    WHERE btrim(value) <> ''
  ) AS permissions;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_role_permissions_atomic(TEXT, TEXT[], UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_role_permissions_atomic(TEXT, TEXT[], UUID, TEXT)
  TO service_role;
