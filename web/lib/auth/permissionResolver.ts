/**
 * Server-Side Permission Resolver
 *
 * Implements 4-layer permission resolution using the database:
 *   Layer 1 (highest): User-level overrides (user_permissions table)
 *   Layer 2 (mid):     Role-level DB overrides (role_permission_overrides table)
 *   Layer 3 (base):    Database role defaults (role_permissions table)
 *   Layer 4 (fallback): Code defaults (BASE_ROLE_PERMISSIONS + ROLE_HIERARCHY)
 *
 * Only used server-side (API routes, Server Actions).
 * Client-side uses usePermissions, which resolves the same database layers.
 */

import { createServiceClient } from '@/lib/supabase/server';
import { getFlattenedPermissions, hasPermission, UserRole, PermissionCode } from './core';

export interface ResolvedPermissions {
  granted: Set<PermissionCode>;
  denied: Set<PermissionCode>;
}

/**
 * Get the effective permissions for a role without applying user-level overrides.
 * Used by administration and monitoring tools that inspect a role itself.
 */
export async function getEffectiveRolePermissions(role: UserRole): Promise<ResolvedPermissions> {
  const granted = new Set<PermissionCode>(getFlattenedPermissions(role));
  const denied = new Set<PermissionCode>();

  if (role === 'super_admin') {
    granted.add('*');
    return { granted, denied };
  }

  try {
    const supabase = createServiceClient();
    const [defaultsResult, overridesResult] = await Promise.all([
      supabase.from('role_permissions').select('permission_code').eq('role', role),
      supabase
        .from('role_permission_overrides')
        .select('permission_code, is_denied')
        .eq('role', role),
    ]);

    for (const permission of defaultsResult.data || []) {
      granted.add(permission.permission_code as PermissionCode);
    }

    for (const override of overridesResult.data || []) {
      const code = override.permission_code as PermissionCode;
      if (override.is_denied) {
        denied.add(code);
        granted.delete(code);
      } else {
        granted.add(code);
        denied.delete(code);
      }
    }
  } catch (err) {
    console.warn('[getEffectiveRolePermissions] DB check failed, using code defaults only:', err);
  }

  return { granted, denied };
}

export interface ServerPermissionResolution {
  allowed: boolean;
  isCustomOverride: boolean;
}

/**
 * Check if a user has a specific permission using 4-layer resolution,
 * executing the 3 database lookups concurrently for low latency.
 * Falls back to code-only check if DB is unreachable.
 */
export async function resolveServerPermissionWithSource(
  userId: string,
  role: UserRole,
  permission: PermissionCode
): Promise<ServerPermissionResolution> {
  if (role === 'super_admin') {
    return { allowed: true, isCustomOverride: false };
  }

  try {
    const supabase = createServiceClient();
    const nowIso = new Date().toISOString();

    const [{ data: userPerm }, { data: rolePerm }, { data: roleDefault }] = await Promise.all([
      // ── Layer 1: User-level overrides ──
      supabase
        .from('user_permissions')
        .select('is_denied')
        .eq('user_id', userId)
        .eq('permission_code', permission)
        .or('expires_at.is.null,expires_at.gt.' + nowIso)
        .maybeSingle(),
      // ── Layer 2: Role-level DB overrides ──
      supabase
        .from('role_permission_overrides')
        .select('is_denied')
        .eq('role', role)
        .eq('permission_code', permission)
        .maybeSingle(),
      // ── Layer 3: Database defaults assigned to the role ──
      supabase
        .from('role_permissions')
        .select('permission_code')
        .eq('role', role)
        .eq('permission_code', permission)
        .maybeSingle(),
    ]);

    if (userPerm !== null) {
      return {
        allowed: !userPerm.is_denied,
        isCustomOverride: !userPerm.is_denied,
      };
    }

    if (rolePerm !== null) {
      return { allowed: !rolePerm.is_denied, isCustomOverride: false };
    }

    if (roleDefault !== null) {
      return { allowed: true, isCustomOverride: false };
    }
  } catch (err) {
    // DB unavailable — fall back to code defaults
    console.warn('[resolveServerPermission] DB check failed, falling back to code defaults:', err);
  }

  // ── Layer 4: Code defaults ──
  return { allowed: hasPermission(role, permission), isCustomOverride: false };
}

/**
 * Check if a user has a specific permission using 4-layer resolution.
 * Falls back to code-only check if DB is unreachable.
 */
export async function resolveServerPermission(
  userId: string,
  role: UserRole,
  permission: PermissionCode
): Promise<boolean> {
  const result = await resolveServerPermissionWithSource(userId, role, permission);
  return result.allowed;
}

/**
 * Get the full effective permission set for a user.
 * Returns which permissions are granted/denied across all 3 layers.
 */
export async function getEffectivePermissions(
  userId: string,
  role: UserRole
): Promise<ResolvedPermissions> {
  const codeDefaults = getFlattenedPermissions(role);
  const granted = new Set<PermissionCode>(codeDefaults);
  const denied = new Set<PermissionCode>();

  if (role === 'super_admin') {
    granted.add('*');
    return { granted, denied };
  }

  try {
    const supabase = createServiceClient();
    const nowIso = new Date().toISOString();

    const [{ data: roleDefaults }, { data: roleOverrides }, { data: userOverrides }] =
      await Promise.all([
        // Add database role defaults before applying explicit overrides.
        supabase.from('role_permissions').select('permission_code').eq('role', role),
        // Fetch role overrides
        supabase
          .from('role_permission_overrides')
          .select('permission_code, is_denied')
          .eq('role', role),
        // Fetch user overrides (highest priority — can override role overrides)
        supabase
          .from('user_permissions')
          .select('permission_code, is_denied')
          .eq('user_id', userId)
          .or('expires_at.is.null,expires_at.gt.' + nowIso),
      ]);

    for (const permission of roleDefaults || []) {
      granted.add(permission.permission_code as PermissionCode);
    }

    for (const override of roleOverrides || []) {
      const code = override.permission_code as PermissionCode;
      if (override.is_denied) {
        denied.add(code);
        granted.delete(code);
      } else {
        granted.add(code);
        denied.delete(code);
      }
    }

    for (const override of userOverrides || []) {
      const code = override.permission_code as PermissionCode;
      if (override.is_denied) {
        denied.add(code);
        granted.delete(code);
      } else {
        granted.add(code);
        denied.delete(code);
      }
    }
  } catch (err) {
    console.warn('[getEffectivePermissions] DB check failed, using code defaults only:', err);
  }

  return { granted, denied };
}
