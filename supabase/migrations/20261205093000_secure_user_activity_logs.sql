-- User activity history is append-only server data. Legitimate writers use
-- the service role, so browser sessions must not be able to forge events such
-- as account creation or password resets.

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow admins and owners to manage user activity logs"
  ON public.user_activity_logs;

CREATE POLICY "Allow admins and owners to view user activity logs"
  ON public.user_activity_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE user_id = auth.uid()
        AND role IN ('admin', 'super_admin', 'owner')
    )
  );

-- Keep the existing self-view policy intact. Only server-side code may write.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE
  ON public.user_activity_logs
  FROM anon, authenticated;
GRANT SELECT ON public.user_activity_logs TO authenticated;
GRANT ALL PRIVILEGES ON public.user_activity_logs TO service_role;

