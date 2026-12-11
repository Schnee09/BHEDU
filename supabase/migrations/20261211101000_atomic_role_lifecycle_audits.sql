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

  INSERT INTO public.custom_roles (code, name, description, color, created_by)
  VALUES (p_code, p_name, p_description, p_color, p_created_by);

  DELETE FROM public.role_permission_overrides WHERE role = p_code;

  INSERT INTO public.role_permission_overrides (
    role, permission_code, is_denied, granted_by, notes, updated_at
  )
  SELECT p_code, permission_code, FALSE, p_created_by, p_notes, NOW()
  FROM (
    SELECT DISTINCT btrim(value) AS permission_code
    FROM unnest(COALESCE(p_permissions, ARRAY[]::TEXT[])) AS value
    WHERE btrim(value) <> ''
  ) AS permissions;

  INSERT INTO public.permission_audit_logs (
    action, user_id, permission_code, performed_by, old_value, new_value, reason, scope
  ) VALUES (
    'grant', p_created_by, '*', p_created_by, NULL,
    jsonb_build_object(
      'role', p_code,
      'name', p_name,
      'permissions_count', cardinality(COALESCE(p_permissions, ARRAY[]::TEXT[]))
    ),
    'Created custom role ' || p_code,
    'role'
  );

  RETURN TRUE;
END;
$$;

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
      p_role, p_permissions, p_granted_by, p_notes
    );
  END IF;

  INSERT INTO public.permission_audit_logs (
    action, user_id, permission_code, performed_by, old_value, new_value, reason, scope
  ) VALUES (
    'grant', p_granted_by, '*', p_granted_by, NULL,
    jsonb_build_object(
      'role', p_role,
      'name', p_name,
      'description', p_description,
      'color', p_color,
      'permissions_count', CASE
        WHEN p_permissions IS NULL THEN NULL
        ELSE cardinality(p_permissions)
      END
    ),
    COALESCE(p_notes, 'Updated custom role ' || p_role),
    'role'
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_custom_role_atomic(
  p_role TEXT,
  p_performed_by UUID
)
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

  SELECT TRUE INTO v_role_exists
  FROM public.custom_roles
  WHERE code = p_role
  FOR UPDATE;

  IF NOT COALESCE(v_role_exists, FALSE) THEN
    RETURN FALSE;
  END IF;

  DELETE FROM public.role_permission_overrides WHERE role = p_role;
  DELETE FROM public.custom_roles WHERE code = p_role;

  INSERT INTO public.permission_audit_logs (
    action, user_id, permission_code, performed_by, old_value, new_value, reason, scope
  ) VALUES (
    'revoke', p_performed_by, '*', p_performed_by,
    jsonb_build_object('role', p_role), NULL,
    'Deleted custom role ' || p_role,
    'role'
  );

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_system_role_permissions_atomic(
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
  v_permission_count INTEGER;
BEGIN
  v_permission_count := public.sync_role_permissions_atomic(
    p_role, p_permissions, p_granted_by, p_notes
  );

  INSERT INTO public.permission_audit_logs (
    action, user_id, permission_code, performed_by, old_value, new_value, reason, scope
  ) VALUES (
    'grant', p_granted_by, '*', p_granted_by, NULL,
    jsonb_build_object('role', p_role, 'permissions_count', v_permission_count),
    COALESCE(p_notes, 'Updated system role permissions for ' || p_role),
    'role'
  );

  RETURN v_permission_count;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_custom_role_atomic(TEXT, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_custom_role_atomic(TEXT, UUID)
  TO service_role;
REVOKE EXECUTE ON FUNCTION public.delete_custom_role_atomic(TEXT) FROM service_role;

REVOKE ALL ON FUNCTION public.sync_system_role_permissions_atomic(TEXT, TEXT[], UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_system_role_permissions_atomic(TEXT, TEXT[], UUID, TEXT)
  TO service_role;
