/**
 * Current User API
 * GET /api/auth/me - Get current authenticated user
 * Updated: 2025-12-05
 */

import { NextResponse } from 'next/server';
import { handleApiError, AuthenticationError, AuthorizationError } from '@/lib/api/errors';
import { getAuthContext } from '@/lib/auth/guard';

export async function GET(request: Request) {
  try {
    const auth = await getAuthContext(request);
    if (!auth.profile || !auth.user) {
      throw new AuthenticationError(auth.reason || 'Not authenticated');
    }
    if (!auth.authorized) {
      throw new AuthorizationError(auth.reason || 'Forbidden');
    }

    return NextResponse.json({
      success: true,
      user: {
        id: auth.profile.id,
        auth_user_id: auth.user.id,
        email: auth.profile.email || auth.user.email,
        full_name: auth.profile.full_name,
        role: auth.role,
        is_active: auth.profile.is_active,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
