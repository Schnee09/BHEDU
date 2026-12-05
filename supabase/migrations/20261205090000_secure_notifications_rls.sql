-- Restore row-level security after legacy migrations disabled it and installed
-- an unrestricted "Allow all" policy. Notifications may reference either an
-- auth user id or the corresponding profile id, so both forms are supported.

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notifications'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.notifications',
      policy_record.policyname
    );
  END LOOP;
END
$$;

CREATE POLICY "Notifications_Select_Own"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id = public.get_current_profile_id()
  );

CREATE POLICY "Notifications_Update_Own"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id = public.get_current_profile_id()
  )
  WITH CHECK (
    user_id = auth.uid()
    OR user_id = public.get_current_profile_id()
  );

CREATE POLICY "Notifications_Delete_Own"
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR user_id = public.get_current_profile_id()
  );

REVOKE ALL ON TABLE public.notifications FROM anon;
REVOKE INSERT ON TABLE public.notifications FROM authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;
GRANT ALL ON TABLE public.notifications TO service_role;
