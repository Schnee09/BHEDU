CREATE OR REPLACE FUNCTION public.grant_user_permission_atomic(
  p_user_id UUID,
  p_permission_code TEXT,
  p_granted_by UUID,
  p_expires_at TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_old_value JSONB;
  v_permission JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('user_permission:' || p_user_id::TEXT || ':' || p_permission_code, 0)
  );

  SELECT to_jsonb(existing_permission)
  INTO v_old_value
  FROM public.user_permissions AS existing_permission
  WHERE user_id = p_user_id
    AND permission_code = p_permission_code;

  INSERT INTO public.user_permissions AS saved_permission (
    user_id,
    permission_code,
    granted_by,
    granted_at,
    expires_at,
    is_denied,
    notes
  )
  VALUES (
    p_user_id,
    p_permission_code,
    p_granted_by,
    NOW(),
    p_expires_at,
    FALSE,
    p_notes
  )
  ON CONFLICT (user_id, permission_code)
  DO UPDATE SET
    granted_by = EXCLUDED.granted_by,
    granted_at = NOW(),
    expires_at = EXCLUDED.expires_at,
    is_denied = FALSE,
    notes = EXCLUDED.notes
  RETURNING to_jsonb(saved_permission.*) INTO v_permission;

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
    'grant',
    p_user_id,
    p_permission_code,
    p_granted_by,
    v_old_value,
    jsonb_build_object('expires_at', p_expires_at, 'notes', p_notes),
    p_notes,
    'user'
  );

  RETURN v_permission;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_user_permission_atomic(
  p_user_id UUID,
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
  PERFORM pg_advisory_xact_lock(
    hashtextextended('user_permission:' || p_user_id::TEXT || ':' || p_permission_code, 0)
  );

  DELETE FROM public.user_permissions AS removed_permission
  WHERE user_id = p_user_id
    AND permission_code = p_permission_code
  RETURNING to_jsonb(removed_permission.*) INTO v_old_value;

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
    scope
  )
  VALUES (
    'revoke',
    p_user_id,
    p_permission_code,
    p_performed_by,
    v_old_value,
    NULL,
    'user'
  );

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_user_permission_atomic(
  UUID, TEXT, UUID, TIMESTAMPTZ, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_user_permission_atomic(
  UUID, TEXT, UUID, TIMESTAMPTZ, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.revoke_user_permission_atomic(UUID, TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_user_permission_atomic(UUID, TEXT, UUID)
  TO service_role;
