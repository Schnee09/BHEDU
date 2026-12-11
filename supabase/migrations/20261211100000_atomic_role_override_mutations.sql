CREATE OR REPLACE FUNCTION public.set_role_permission_override_atomic(
  p_role TEXT,
  p_permission_code TEXT,
  p_is_denied BOOLEAN,
  p_granted_by UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_old_value JSONB;
  v_override JSONB;
BEGIN
  IF btrim(COALESCE(p_role, '')) = '' OR btrim(COALESCE(p_permission_code, '')) = '' THEN
    RAISE EXCEPTION 'Role and permission code are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_role, 0));

  SELECT to_jsonb(existing_override)
  INTO v_old_value
  FROM public.role_permission_overrides AS existing_override
  WHERE role = p_role
    AND permission_code = p_permission_code;

  INSERT INTO public.role_permission_overrides AS saved_override (
    role,
    permission_code,
    is_denied,
    granted_by,
    notes,
    updated_at
  )
  VALUES (
    p_role,
    p_permission_code,
    p_is_denied,
    p_granted_by,
    p_notes,
    NOW()
  )
  ON CONFLICT (role, permission_code)
  DO UPDATE SET
    is_denied = EXCLUDED.is_denied,
    granted_by = EXCLUDED.granted_by,
    notes = EXCLUDED.notes,
    updated_at = NOW()
  RETURNING to_jsonb(saved_override.*) INTO v_override;

  INSERT INTO public.permission_audit_logs (
    action,
    user_id,
    permission_code,
    performed_by,
    old_value,
    new_value,
    reason,
    scope
  )
  VALUES (
    CASE WHEN p_is_denied THEN 'deny' ELSE 'grant' END,
    p_granted_by,
    p_permission_code,
    p_granted_by,
    v_old_value,
    jsonb_build_object('role', p_role, 'is_denied', p_is_denied, 'notes', p_notes),
    p_notes,
    'role'
  );

  RETURN v_override;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_role_permission_override_atomic(
  p_role TEXT,
  p_permission_code TEXT,
  p_performed_by UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_old_value JSONB;
BEGIN
  IF btrim(COALESCE(p_role, '')) = '' OR btrim(COALESCE(p_permission_code, '')) = '' THEN
    RAISE EXCEPTION 'Role and permission code are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('role_permissions:' || p_role, 0));

  DELETE FROM public.role_permission_overrides AS removed_override
  WHERE role = p_role
    AND permission_code = p_permission_code
  RETURNING to_jsonb(removed_override.*) INTO v_old_value;

  IF v_old_value IS NULL THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.permission_audit_logs (
    action,
    user_id,
    permission_code,
    performed_by,
    old_value,
    new_value,
    reason,
    scope
  )
  VALUES (
    'revoke',
    p_performed_by,
    p_permission_code,
    p_performed_by,
    v_old_value,
    NULL,
    'Override removed; reverted to code default',
    'role'
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_role_permission_override_atomic(
  TEXT, TEXT, BOOLEAN, UUID, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_role_permission_override_atomic(
  TEXT, TEXT, BOOLEAN, UUID, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.remove_role_permission_override_atomic(TEXT, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_role_permission_override_atomic(TEXT, TEXT, UUID)
  TO service_role;
