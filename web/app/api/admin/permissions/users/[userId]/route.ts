/**
 * User Permissions API
 * Grant, revoke, and manage permissions for specific users
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getAuthContext } from '@/lib/auth/guard';
import { canManageUserPermissions, isValidPermissionCode } from '@/lib/auth/permissionManagement';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import type { PermissionCode, UserRole } from '@/lib/auth/core';

interface RouteContext {
  params: Promise<{ userId: string }>;
}

const MAX_PERMISSION_NOTES_LENGTH = 500;

// GET /api/admin/permissions/users/[userId] - Get user's permissions
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { userId } = await context.params;
    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile || !auth.role) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }

    const serviceClient = createServiceClient();

    // Get target user's profile
    const { data: targetUser, error: targetError } = await serviceClient
      .from('profiles')
      .select('id, full_name, role, email')
      .eq('id', userId)
      .single();

    if (targetError) {
      console.error('[Permissions API] Target user fetch error:', targetError);
      return NextResponse.json(
        {
          error: 'User fetch error',
          details: targetError.message,
        },
        { status: 500 }
      );
    }

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (
      !canManageUserPermissions({
        actorId: auth.profile.id,
        actorRole: auth.role,
        targetId: targetUser.id,
        targetRole: targetUser.role as UserRole,
      })
    ) {
      return NextResponse.json(
        { error: 'Cannot manage permissions for this user' },
        { status: 403 }
      );
    }

    // Get user's custom permissions - handle missing table gracefully
    let customPerms: any[] = [];
    try {
      const { data, error } = await serviceClient
        .from('user_permissions')
        .select('*')
        .eq('user_id', userId);

      if (error) {
        console.warn('[Permissions API] user_permissions query error:', error.message, error.code);
      } else {
        customPerms = data || [];
      }
    } catch {
      console.warn('[Permissions API] user_permissions not available');
    }

    // Get role default permissions - handle missing table gracefully
    let rolePerms: string[] = [];
    try {
      const { data, error } = await serviceClient
        .from('role_permissions')
        .select('permission_code')
        .eq('role', targetUser.role);

      if (error) {
        console.warn('[Permissions API] role_permissions query error:', error.message, error.code);
      } else {
        rolePerms = data?.map((p) => p.permission_code) || [];
      }
    } catch {
      console.warn('[Permissions API] role_permissions not available');
    }

    console.log(
      '[Permissions API] Success - rolePerms:',
      rolePerms.length,
      'customPerms:',
      customPerms.length
    );

    return NextResponse.json({
      user: targetUser,
      rolePermissions: rolePerms,
      customPermissions: customPerms,
    });
  } catch (error) {
    console.error('[Permissions API] GET error:', error);
    return NextResponse.json(
      {
        error: 'Internal error',
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}

// POST /api/admin/permissions/users/[userId] - Grant permission to user
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { userId } = await context.params;

    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile || !auth.role) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }

    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
    const { permission_code, expires_at, notes } = body;

    if (typeof permission_code !== 'string' || !isValidPermissionCode(permission_code)) {
      return NextResponse.json({ error: 'Invalid permission_code' }, { status: 400 });
    }
    if (
      notes !== undefined &&
      notes !== null &&
      (typeof notes !== 'string' || notes.trim().length > MAX_PERMISSION_NOTES_LENGTH)
    ) {
      return NextResponse.json({ error: 'Invalid notes' }, { status: 400 });
    }
    if (
      expires_at !== undefined &&
      expires_at !== null &&
      (typeof expires_at !== 'string' ||
        expires_at.length > 50 ||
        !Number.isFinite(Date.parse(expires_at)))
    ) {
      return NextResponse.json({ error: 'Invalid expires_at' }, { status: 400 });
    }

    const normalizedNotes = typeof notes === 'string' ? notes.trim() || null : null;
    const normalizedExpiry =
      typeof expires_at === 'string' ? new Date(expires_at).toISOString() : null;

    const serviceClient = createServiceClient();
    const { data: targetUser, error: targetError } = await serviceClient
      .from('profiles')
      .select('id, role')
      .eq('id', userId)
      .maybeSingle();

    if (targetError) {
      console.error('[Permissions API] Target user fetch error:', targetError);
      return NextResponse.json({ error: 'Failed to fetch target user' }, { status: 500 });
    }

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (
      !canManageUserPermissions({
        actorId: auth.profile.id,
        actorRole: auth.role,
        targetId: targetUser.id,
        targetRole: targetUser.role as UserRole,
      })
    ) {
      return NextResponse.json(
        { error: 'Cannot manage permissions for this user' },
        { status: 403 }
      );
    }

    if (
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

    // Grant permission
    const { data, error } = await serviceClient
      .from('user_permissions')
      .upsert(
        {
          user_id: userId,
          permission_code,
          granted_by: auth.profile.id,
          expires_at: normalizedExpiry,
          is_denied: false,
          notes: normalizedNotes,
        },
        {
          onConflict: 'user_id,permission_code',
        }
      )
      .select()
      .single();

    if (error) {
      console.error('[Permissions API] Grant permission error:', error);
      return NextResponse.json(
        {
          error: 'Failed to grant permission',
          details: error.message,
          code: error.code,
        },
        { status: 500 }
      );
    }

    // Log to audit (don't fail if this errors)
    try {
      await serviceClient.from('permission_audit_logs').insert({
        action: 'grant',
        user_id: userId,
        permission_code,
        performed_by: auth.profile.id,
        new_value: { expires_at: normalizedExpiry, notes: normalizedNotes },
        reason: normalizedNotes,
      });
    } catch (auditError) {
      console.warn('[Permissions API] Audit log error (non-fatal):', auditError);
    }

    return NextResponse.json({ success: true, permission: data });
  } catch (error) {
    console.error('Grant permission error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

// DELETE /api/admin/permissions/users/[userId] - Revoke permission from user
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { userId } = await context.params;
    const { searchParams } = new URL(request.url);
    const permission_code = searchParams.get('permission_code');

    const auth = await getAuthContext(request, 'permissions.manage');
    if (!auth.authorized || !auth.profile || !auth.role) {
      return NextResponse.json(
        { error: auth.reason || 'Forbidden' },
        { status: auth.user ? 403 : 401 }
      );
    }
    if (!permission_code || !isValidPermissionCode(permission_code)) {
      return NextResponse.json({ error: 'Invalid permission_code' }, { status: 400 });
    }

    const serviceClient = createServiceClient();
    const { data: targetUser, error: targetError } = await serviceClient
      .from('profiles')
      .select('id, role')
      .eq('id', userId)
      .maybeSingle();

    if (targetError) {
      console.error('[Permissions API] Target user fetch error:', targetError);
      return NextResponse.json({ error: 'Failed to fetch target user' }, { status: 500 });
    }

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (
      !canManageUserPermissions({
        actorId: auth.profile.id,
        actorRole: auth.role,
        targetId: targetUser.id,
        targetRole: targetUser.role as UserRole,
      })
    ) {
      return NextResponse.json(
        { error: 'Cannot manage permissions for this user' },
        { status: 403 }
      );
    }

    // Get old value for audit
    const { data: oldPerm, error: oldPermError } = await serviceClient
      .from('user_permissions')
      .select('*')
      .eq('user_id', userId)
      .eq('permission_code', permission_code)
      .maybeSingle();

    if (oldPermError) {
      console.error('[Permissions API] Existing permission fetch error:', oldPermError);
      return NextResponse.json({ error: 'Failed to fetch existing permission' }, { status: 500 });
    }

    if (
      oldPerm?.is_denied &&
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

    // Delete permission
    const { error } = await serviceClient
      .from('user_permissions')
      .delete()
      .eq('user_id', userId)
      .eq('permission_code', permission_code);

    if (error) {
      console.error('Revoke permission error:', error);
      return NextResponse.json(
        {
          error: 'Failed to revoke permission',
          details: error.message,
        },
        { status: 500 }
      );
    }

    // Log to audit
    try {
      await serviceClient.from('permission_audit_logs').insert({
        action: 'revoke',
        user_id: userId,
        permission_code,
        performed_by: auth.profile.id,
        old_value: oldPerm,
      });
    } catch (auditError) {
      console.warn('[Permissions API] Audit log error (non-fatal):', auditError);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Revoke permission error:', error);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
