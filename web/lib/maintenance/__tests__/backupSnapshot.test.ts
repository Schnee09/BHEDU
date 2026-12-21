import {
  computeSnapshotSha256,
  formatBackupFolderName,
  summarizeBackupSnapshot,
} from '../backupSnapshot';

describe('backupSnapshot helpers', () => {
  it('computes deterministic SHA-256 hex digest', () => {
    const hashA = computeSnapshotSha256('{"hello":"bh-edu"}');
    const hashB = computeSnapshotSha256('{"hello":"bh-edu"}');
    const hashC = computeSnapshotSha256('{"hello":"other"}');

    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
  });

  it('formats backup folder names deterministically in UTC', () => {
    const folder = formatBackupFolderName(new Date('2026-12-21T08:05:09.000Z'));
    expect(folder).toBe('snapshot_20261221_080509');
  });

  it('summarizes counts and excludes cancelled invoices and soft-deleted rows', () => {
    const summary = summarizeBackupSnapshot({
      createdAt: '2026-12-21T08:05:09.000Z',
      projectRef: 'mwncwhkdimnjovxzhtjm',
      tables: {
        profiles: [
          { id: 's1', role: 'student', deleted_at: null },
          { id: 's2', role: 'student', deleted_at: '2026-12-01T00:00:00Z' },
          { id: 't1', role: 'teacher', deleted_at: null },
        ],
        classes: [
          { id: 'c1', deleted_at: null },
          { id: 'c2', deleted_at: '2026-11-01T00:00:00Z' },
        ],
        enrollments: [
          { id: 'e1', deleted_at: null },
          { id: 'e2', deleted_at: '2026-11-01T00:00:00Z' },
        ],
        invoices: [
          { id: 'i1', status: 'paid', total_amount: 1_000_000, paid_amount: 1_000_000 },
          { id: 'i2', status: 'partial', total_amount: 1_400_000, paid_amount: 400_000 },
          { id: 'i3', status: 'cancelled', total_amount: 999_000, paid_amount: 0 },
        ],
      },
      skippedTables: { weekly_notes: 'missing table' },
      errors: {},
    });

    expect(summary).toEqual({
      createdAt: '2026-12-21T08:05:09.000Z',
      projectRef: 'mwncwhkdimnjovxzhtjm',
      tableCounts: {
        profiles: 3,
        classes: 2,
        enrollments: 2,
        invoices: 3,
      },
      roleCounts: { student: 1, teacher: 1 },
      activeClassesCount: 1,
      activeEnrollmentsCount: 1,
      nonCancelledInvoicesCount: 2,
      openInvoicesCount: 1,
      totalBilled: 2_400_000,
      totalPaid: 1_400_000,
      totalOpenDebt: 1_000_000,
      skippedTables: ['weekly_notes'],
      errorTables: [],
    });
  });
});
