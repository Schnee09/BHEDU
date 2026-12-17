-- Harden RLS policies and SECURITY DEFINER RPC access:
-- 1. Restrict analytics and relationship-check SECURITY DEFINER RPCs to
--    service_role so students/parents cannot query center-wide metrics,
--    student rankings, class averages, other classes' attendance, or other
--    parents' linked students directly via PostgREST.
-- 2. Drop legacy 0-argument overloads of get_grade_distribution and
--    get_weekly_attendance that cause PGRST203 ambiguity.
-- 3. Ensure every SECURITY DEFINER function in public has an explicit search_path.
-- 4. Drop overly-permissive legacy finance policies (USING (true)) and keep
--    direct finance table access restricted to service_role.

DROP FUNCTION IF EXISTS public.get_grade_distribution();
DROP FUNCTION IF EXISTS public.get_weekly_attendance();

DO $$
DECLARE
  function_record RECORD;
BEGIN
  FOR function_record IN
    SELECT p.oid::regprocedure AS function_signature
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'can_parent_access_student',
        'count_pending_parent_links',
        'get_attendance_rate',
        'get_class_attendance',
        'get_class_attendance_stats',
        'get_class_averages',
        'get_grade_distribution',
        'get_linked_students',
        'get_school_metrics',
        'get_student_rankings',
        'get_weekly_attendance'
      )
  LOOP
    EXECUTE format(
      'REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated',
      function_record.function_signature
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %s TO service_role',
      function_record.function_signature
    );
  END LOOP;
END
$$;

DO $$
DECLARE
  function_record RECORD;
BEGIN
  FOR function_record IN
    SELECT p.oid::regprocedure AS function_signature
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND NOT EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::TEXT[])) AS setting
        WHERE setting LIKE 'search_path=%'
      )
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %s SET search_path TO public, extensions',
      function_record.function_signature
    );
  END LOOP;
END
$$;

-- Remove legacy finance policies that allowed USING (true) or legacy auth.uid() checks
DROP POLICY IF EXISTS "Anyone can view fee assignments" ON public.fee_assignments;
DROP POLICY IF EXISTS "Admins can manage fee assignments" ON public.fee_assignments;
DROP POLICY IF EXISTS "Anyone can view schedule installments" ON public.payment_schedule_installments;
DROP POLICY IF EXISTS "Anyone can view active fee types" ON public.fee_types;
DROP POLICY IF EXISTS "Admins can manage fee types" ON public.fee_types;
DROP POLICY IF EXISTS "Anyone can view active payment schedules" ON public.payment_schedules;
DROP POLICY IF EXISTS "Anyone can view active payment methods" ON public.payment_methods;
DROP POLICY IF EXISTS "Users can view items from invoices they can see" ON public.invoice_items;
DROP POLICY IF EXISTS "Users can view allocations from payments they can see" ON public.payment_allocations;
DROP POLICY IF EXISTS "Students can view their own account" ON public.student_accounts;
DROP POLICY IF EXISTS "Admins can insert/update accounts" ON public.student_accounts;
DROP POLICY IF EXISTS "Staff can manage student accounts" ON public.student_accounts;
DROP POLICY IF EXISTS "Students can view their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Staff can manage invoices" ON public.invoices;
DROP POLICY IF EXISTS "Students can view their payments" ON public.payments;
DROP POLICY IF EXISTS "Staff can manage payments" ON public.payments;

-- Replace with explicit staff-only policies and revoke direct client grants on
-- server-only finance tables (all finance UI flows use guarded Next.js API routes).
DO $$
DECLARE
  finance_table TEXT;
BEGIN
  FOREACH finance_table IN ARRAY ARRAY[
    'fee_types',
    'fee_assignments',
    'payment_methods',
    'payment_schedules',
    'payment_schedule_installments',
    'invoice_items',
    'payment_allocations'
  ]
  LOOP
    IF to_regclass(format('public.%I', finance_table)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', finance_table);
      EXECUTE format('DROP POLICY IF EXISTS "Finance staff manage all" ON public.%I', finance_table);
      EXECUTE format(
        'CREATE POLICY "Finance staff manage all" ON public.%I FOR ALL TO authenticated USING (public.get_current_user_role() IN (''super_admin'', ''owner'', ''admin'', ''staff'')) WITH CHECK (public.get_current_user_role() IN (''super_admin'', ''owner'', ''admin'', ''staff''))',
        finance_table
      );
    END IF;
  END LOOP;
END
$$;

DO $$
DECLARE
  server_finance_table TEXT;
BEGIN
  FOREACH server_finance_table IN ARRAY ARRAY[
    'student_accounts',
    'invoices',
    'invoice_items',
    'payments',
    'payment_allocations',
    'fee_types',
    'fee_assignments',
    'payment_methods',
    'payment_schedules',
    'payment_schedule_installments'
  ]
  LOOP
    IF to_regclass(format('public.%I', server_finance_table)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', server_finance_table);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', server_finance_table);
    END IF;
  END LOOP;
END
$$;

-- Include owner role in parent_student_links management policy
DROP POLICY IF EXISTS "Admin staff manage parent links" ON public.parent_student_links;
CREATE POLICY "Admin staff manage parent links"
  ON public.parent_student_links
  FOR ALL
  TO authenticated
  USING (public.get_current_user_role() IN ('super_admin', 'owner', 'admin', 'staff'))
  WITH CHECK (public.get_current_user_role() IN ('super_admin', 'owner', 'admin', 'staff'));
