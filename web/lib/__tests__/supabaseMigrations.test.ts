import fs from 'node:fs';
import path from 'node:path';

const migrationsDirectory = path.resolve(process.cwd(), '..', 'supabase', 'migrations');

describe('Supabase migrations', () => {
  const migrationFiles = fs
    .readdirSync(migrationsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name);

  it('uses a unique version for every migration', () => {
    const versions = migrationFiles.map((file) => file.split('_', 1)[0]);

    expect(new Set(versions).size).toBe(versions.length);
  });

  it('keeps semester activation atomic without unused row variables', () => {
    const migration = fs.readFileSync(
      path.join(
        migrationsDirectory,
        '20261216100000_remove_unused_semester_activation_variable.sql'
      ),
      'utf8'
    );

    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended('semesters_active', 0))");
    expect(migration).toContain('FOR UPDATE');
    expect(migration).not.toContain('v_target');
  });

  it('hardens payment, allocation, and refund RPCs against over-allocation, deadlocks, and replay', () => {
    const migration = fs.readFileSync(
      path.join(
        migrationsDirectory,
        '20261216110000_harden_payment_allocation_and_refund_rpcs.sql'
      ),
      'utf8'
    );

    expect(migration).toContain(
      'DROP FUNCTION IF EXISTS public.allocate_student_payment_atomic(UUID, JSONB);'
    );
    expect(migration).toContain(
      'DROP FUNCTION IF EXISTS public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID);'
    );
    expect(migration).toContain('idx_payments_idempotency_key');
    expect(migration).toContain('idx_payment_allocations_idempotency_key');
    expect(migration).toContain('idx_payment_refunds_idempotency_key');
    expect(migration).toContain('FROM public.payment_refund_allocations pra');
    expect(migration).toContain("ORDER BY (value->>'invoice_id')::UUID ASC");
    expect(migration).toContain('ORDER BY i.student_account_id ASC');
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.refund_payment_atomic(UUID, NUMERIC, TEXT, UUID, TEXT)'
    );
  });

  it('restricts analytics and parent-lookup SECURITY DEFINER RPCs to service_role and hardens finance RLS', () => {
    const migration = fs.readFileSync(
      path.join(migrationsDirectory, '20261217100000_harden_rls_and_security_definer_rpcs.sql'),
      'utf8'
    );

    expect(migration).toContain('DROP FUNCTION IF EXISTS public.get_grade_distribution();');
    expect(migration).toContain('DROP FUNCTION IF EXISTS public.get_weekly_attendance();');
    expect(migration).toContain("'get_school_metrics'");
    expect(migration).toContain("'get_student_rankings'");
    expect(migration).toContain("'get_class_averages'");
    expect(migration).toContain("'get_linked_students'");
    expect(migration).toContain("'can_parent_access_student'");
    expect(migration).toContain('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated');
    expect(migration).toContain(
      'DROP POLICY IF EXISTS "Anyone can view fee assignments" ON public.fee_assignments;'
    );
    expect(migration).toContain('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated');
  });

  it('seeds default payment methods idempotently', () => {
    const migration = fs.readFileSync(
      path.join(migrationsDirectory, '20261219100000_seed_default_payment_methods.sql'),
      'utf8'
    );

    expect(migration).toContain("'cash'::public.payment_method_type");
    expect(migration).toContain("'bank_transfer'::public.payment_method_type");
    expect(migration).toContain("'digital_wallet'::public.payment_method_type");
    expect(migration).toContain('WHERE NOT EXISTS');
  });

  it('ensures no client component calls Supabase .rpc() directly', () => {
    const webRoot = process.cwd();
    const clientDirs = ['app', 'components', 'hooks'];
    const rpcCallers: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'api' || entry.name === '__tests__' || entry.name === 'node_modules') {
            continue;
          }
          walk(fullPath);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const content = fs.readFileSync(fullPath, 'utf8');
          if (/['"]use client['"]/.test(content) && /\.rpc\s*\(/.test(content)) {
            rpcCallers.push(path.relative(webRoot, fullPath));
          }
        }
      }
    };

    clientDirs.forEach((dir) => walk(path.join(webRoot, dir)));
    expect(rpcCallers).toEqual([]);
  });
});
