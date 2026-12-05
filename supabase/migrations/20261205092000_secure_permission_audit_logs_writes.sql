-- Permission changes are security-sensitive, append-only audit records.
-- All legitimate writers use the service role, so authenticated clients must
-- not be able to manufacture or alter permission history.

ALTER TABLE public.permission_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "System insert audit logs" ON public.permission_audit_logs;

-- Preserve the existing admin/owner SELECT policy. Only the service role may
-- append or mutate permission audit records.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON public.permission_audit_logs
  FROM anon, authenticated;
GRANT SELECT ON public.permission_audit_logs TO authenticated;
GRANT ALL PRIVILEGES ON public.permission_audit_logs TO service_role;

