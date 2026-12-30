/**
 * @jest-environment node
 */
import { assertTongHopImportPermissions } from '@/lib/imports/tongHopRouteHelper';
import { BACKUP_TABLES } from '@/lib/maintenance/backupSnapshot';
import { getNavigationForPermissions } from '@/lib/auth/navigation.config';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import type { PermissionCode } from '@/lib/auth/core';

jest.mock('@/lib/auth/permissionResolver', () => ({
  resolveServerPermission: jest.fn(),
}));

describe('Wave 4A data hygiene and navigation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requires finance.manage when importing invoices via Tong_Hop', async () => {
    jest.mocked(resolveServerPermission).mockImplementation(async (_id, _role, perm) => {
      return perm === 'classes.manage' || perm === 'enrollments.manage';
    });

    await expect(
      assertTongHopImportPermissions({ id: 'u1', role: 'staff' }, { requireFinanceManage: true })
    ).rejects.toThrow('finance.manage');

    await expect(
      assertTongHopImportPermissions({ id: 'u1', role: 'staff' }, { requireFinanceManage: false })
    ).resolves.toBeUndefined();
  });

  it('lists real schema tables in BACKUP_TABLES without stale names', () => {
    const tables = BACKUP_TABLES as readonly string[];
    expect(tables).toContain('bank_statement_batches');
    expect(tables).toContain('payment_refund_allocations');
    expect(tables).toContain('guardians');
    expect(tables).toContain('import_errors');
    expect(tables).toContain('user_device_tokens');
    expect(tables).not.toContain('bank_statement_imports');
    expect(tables).not.toContain('import_batches');
  });

  it('surfaces parent finance and online requests links in navigation presets', () => {
    const parentHrefs = getNavigationForPermissions(
      new Set<PermissionCode>([
        'parent.view_students',
        'parent.link_student',
        'grades.view',
        'attendance.view',
      ]),
      'parent'
    ).flatMap((s) => (s.links || []).map((l) => l.href));
    expect(parentHrefs).toContain('/dashboard/parent/finance');
    expect(parentHrefs).toContain('/dashboard/requests');

    const studentHrefs = getNavigationForPermissions(
      new Set<PermissionCode>(['classes.view', 'grades.view', 'attendance.view']),
      'student'
    ).flatMap((s) => (s.links || []).map((l) => l.href));
    expect(studentHrefs).toContain('/dashboard/requests');
  });
});
