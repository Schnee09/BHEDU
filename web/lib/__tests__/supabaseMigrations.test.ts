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
});
