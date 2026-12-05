-- Audit records are append-only server data. Historical policies used
-- WITH CHECK (true) without restricting the policy role, which allowed any
-- database role with INSERT privilege to forge audit entries.

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "System can insert audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Service role can insert audit logs" ON public.audit_logs;

-- Keep existing SELECT policies intact. The service role bypasses RLS and is
-- the only application role allowed to append audit records.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM anon, authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL PRIVILEGES ON public.audit_logs TO service_role;

