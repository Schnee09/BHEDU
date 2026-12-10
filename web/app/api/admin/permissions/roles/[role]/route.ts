/**
 * Role Permission Overrides API
 * Allows Super Admin to add/remove permissions from role defaults
 *
 * GET  /api/admin/permissions/roles/[role]  — Get current overrides for a role
 * POST /api/admin/permissions/roles/[role]  — Upsert an override (grant or deny)
 * DELETE /api/admin/permissions/roles/[role]?permission_code=x — Remove an override
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import {
  PermissionCode,
  UserRole,
  BASE_ROLE_PERMISSIONS,
  SYSTEM_PERMISSION_DEFINITIONS,
} from '@/lib/auth/core';
import { getAuthContext } from '@/lib/auth/guard';
import {
  canManageRolePermissions,
  isValidPermissionCode,
  isValidRoleCode,
} from '@/lib/auth/permissionManagement';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';

interface RouteContext {
  params: Promise<{ role: string }>;
}

const MAX_OVERRIDE_NOTES_LENGTH = 500;

// GET — Get current overrides for a role
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { role } = await context.params;

    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }
    if (!isValidRoleCode(role)) {
      return NextResponse.json({ error: 'Invalid role code format' }, { status: 400 });
    }

    const serviceClient = createServiceClient();

    const { data: overrides, error: overridesError } = await serviceClient
      .from('role_permission_overrides')
      .select('*')
      .eq('role', role)
      .order('permission_code');

    if (overridesError) {
      console.error('[Role Perms API] Failed to fetch overrides:', overridesError);
      return NextResponse.json({ error: 'Failed to fetch overrides' }, { status: 500 });
    }

    // Also return the base role_permissions (code defaults with fallback)
    let basePermissions: string[] = [];
    if (role === 'super_admin') {
      basePermissions = SYSTEM_PERMISSION_DEFINITIONS.map((p) => p.code);
    } else {
      const { data: basePerms, error: basePermissionsError } = await serviceClient
        .from('role_permissions')
        .select('permission_code')
        .eq('role', role);

      if (basePermissionsError) {
        console.error('[Role Perms API] Failed to fetch base permissions:', basePermissionsError);
        return NextResponse.json({ error: 'Failed to fetch base permissions' }, { status: 500 });
      }

      if (basePerms && basePerms.length > 0) {
        basePermissions = basePerms.map((p) => p.permission_code);
      } else {
        basePermissions = (BASE_ROLE_PERMISSIONS[role as UserRole] || []).map((p) => String(p));
      }
    }

    return NextResponse.json({
      role,
      overrides: overrides || [],
      basePermissions,
    });
  } catch (err) {
    console.error('[Role Perms API] GET error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

// POST — Upsert a role permission override
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { role } = await context.params;

    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile || !auth.role) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }
    if (!isValidRoleCode(role)) {
      return NextResponse.json({ error: 'Invalid role code format' }, { status: 400 });
    }
    if (!canManageRolePermissions(auth.role, role as UserRole)) {
      return NextResponse.json(
        { error: 'Cannot manage permissions for this role' },
        { status: 403 }
      );
    }

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
    const { permission_code, is_denied = false, notes } = body;

    if (typeof permission_code !== 'string' || !isValidPermissionCode(permission_code)) {
      return NextResponse.json({ error: 'Invalid permission_code' }, { status: 400 });
    }
    if (typeof is_denied !== 'boolean') {
      return NextResponse.json({ error: 'Invalid is_denied value' }, { status: 400 });
    }
    if (
      notes !== undefined &&
      (typeof notes !== 'string' || notes.trim().length > MAX_OVERRIDE_NOTES_LENGTH)
    ) {
      return NextResponse.json({ error: 'Invalid notes' }, { status: 400 });
    }

    if (
      !is_denied &&
      auth.role !== 'super_admin' &&
      !(await resolveServerPermission(
        auth.profile.id,
        auth.role,
        permission_code as PermissionCode
      ))
    ) {
      return NextResponse.json(
        { error: 'Cannot grant a permission you do not have' },
        { status: 403 }
      );
    }

    const normalizedNotes = notes?.trim() || null;

    const serviceClient = createServiceClient();

    // Get old value for audit
    const { data: oldOverride, error: oldOverrideError } = await serviceClient
      .from('role_permission_overrides')
      .select('*')
      .eq('role', role)
      .eq('permission_code', permission_code)
      .maybeSingle();

    if (oldOverrideError) {
      console.error('[Role Perms API] Failed to fetch existing override:', oldOverrideError);
      return NextResponse.json({ error: 'Failed to fetch existing override' }, { status: 500 });
    }

    // Upsert override
    const { data, error } = await serviceClient
      .from('role_permission_overrides')
      .upsert(
        {
          role,
          permission_code,
          is_denied,
          granted_by: auth.profile.id,
          notes: normalizedNotes,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'role,permission_code' }
      )
      .select()
      .single();

    if (error) {
      console.error('[Role Perms API] Upsert error:', error);
      return NextResponse.json(
        { error: 'Failed to save override', details: error.message },
        { status: 500 }
      );
    }

    // Audit log
    await serviceClient.from('permission_audit_logs').insert({
      action: is_denied ? 'deny' : 'grant',
      user_id: auth.profile.id, // role change: user_id = performer for role-level entries
      permission_code,
      performed_by: auth.profile.id,
      old_value: oldOverride || null,
      new_value: { role, is_denied, notes: normalizedNotes },
      reason: normalizedNotes,
      scope: 'role',
    });

    return NextResponse.json({ success: true, override: data });
  } catch (err) {
    console.error('[Role Perms API] POST error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

// DELETE — Remove a role permission override (reverts to code default)
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { role } = await context.params;
    const { searchParams } = new URL(request.url);
    const permission_code = searchParams.get('permission_code');

    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile || !auth.role) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }
    if (!isValidRoleCode(role)) {
      return NextResponse.json({ error: 'Invalid role code format' }, { status: 400 });
    }
    if (!permission_code || !isValidPermissionCode(permission_code)) {
      return NextResponse.json({ error: 'Invalid permission_code' }, { status: 400 });
    }
    if (!canManageRolePermissions(auth.role, role as UserRole)) {
      return NextResponse.json(
        { error: 'Cannot manage permissions for this role' },
        { status: 403 }
      );
    }

    const serviceClient = createServiceClient();

    // Get old value for audit
    const { data: oldOverride, error: oldOverrideError } = await serviceClient
      .from('role_permission_overrides')
      .select('*')
      .eq('role', role)
      .eq('permission_code', permission_code)
      .maybeSingle();

    if (oldOverrideError) {
      console.error('[Role Perms API] Failed to fetch existing override:', oldOverrideError);
      return NextResponse.json({ error: 'Failed to fetch existing override' }, { status: 500 });
    }

    if (
      oldOverride?.is_denied &&
      auth.role !== 'super_admin' &&
      !(await resolveServerPermission(
        auth.profile.id,
        auth.role,
        permission_code as PermissionCode
      ))
    ) {
      return NextResponse.json(
        { error: 'Cannot restore a permission you do not have' },
        { status: 403 }
      );
    }

    const { error } = await serviceClient
      .from('role_permission_overrides')
      .delete()
      .eq('role', role)
      .eq('permission_code', permission_code);

    if (error) {
      console.error('[Role Perms API] Delete error:', error);
      return NextResponse.json({ error: 'Failed to remove override' }, { status: 500 });
    }

    // Audit log
    await serviceClient.from('permission_audit_logs').insert({
      action: 'revoke',
      user_id: auth.profile.id,
      permission_code,
      performed_by: auth.profile.id,
      old_value: oldOverride || null,
      new_value: null,
      reason: 'Override removed — reverted to code default',
      scope: 'role',
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[Role Perms API] DELETE error:', err);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
