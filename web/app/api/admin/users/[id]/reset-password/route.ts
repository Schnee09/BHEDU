/**
 * User Password Reset API
 * POST /api/admin/users/[id]/reset-password - Reset user password
 */

import { NextResponse } from 'next/server';
import { getDataClient } from '@/lib/auth/dataClient';
import { getAuthContext } from '@/lib/auth/guard';
import { generatePasswordResetEmail, sendEmail } from '@/lib/email/emailService';
import { logger } from '@/lib/logger';
import { canManageUserPermissions } from '@/lib/auth/permissionManagement';
import { getAppBaseUrl } from '@/lib/config/appUrl';
import { isManagedVirtualEmail } from '@/lib/auth/identifierLookup';
import type { UserRole } from '@/lib/auth/core';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthContext(request, 'users.edit');
    if (!auth.profile) {
      return NextResponse.json({ error: auth.reason || 'Unauthorized' }, { status: 401 });
    }
    if (!auth.authorized || !auth.role) {
      return NextResponse.json({ error: auth.reason || 'Forbidden' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
    const { new_password, send_email = true } = body;

    if (typeof new_password !== 'string' || new_password.length < 8 || new_password.length > 128) {
      return NextResponse.json(
        { error: 'Password must be between 8 and 128 characters long' },
        { status: 400 }
      );
    }
    if (typeof send_email !== 'boolean') {
      return NextResponse.json({ error: 'Invalid send_email value' }, { status: 400 });
    }

    const { supabase } = await getDataClient(request);

    const { data: userProfile, error: profileError } = await supabase
      .from('profiles')
      .select('id, user_id, role, full_name, email, personal_email, is_managed')
      .eq('id', id)
      .maybeSingle();

    if (profileError) {
      logger.error('Error loading password reset target', profileError);
      return NextResponse.json({ error: 'Failed to load user account' }, { status: 500 });
    }
    if (!userProfile) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    if (
      !canManageUserPermissions({
        actorId: auth.profile.id,
        actorRole: auth.role,
        targetId: userProfile.id,
        targetRole: userProfile.role as UserRole,
      })
    ) {
      return NextResponse.json(
        { error: 'Cannot reset the password of this account' },
        { status: 403 }
      );
    }
    if (!userProfile.user_id) {
      return NextResponse.json(
        { error: 'User profile is not linked to a login account' },
        { status: 409 }
      );
    }

    // Update user password
    const { error: passwordError } = await supabase.auth.admin.updateUserById(userProfile.user_id, {
      password: new_password,
    });

    if (passwordError) {
      logger.error('Error resetting password', passwordError);
      return NextResponse.json({ error: 'Failed to reset password' }, { status: 500 });
    }

    const { error: activityLogError } = await supabase.from('user_activity_logs').insert({
      user_id: id,
      action: 'password_reset',
      description: `Password reset by admin: ${auth.profile.email}`,
      metadata: { reset_by: auth.profile.id },
    });
    if (activityLogError) {
      logger.error('Password reset succeeded but activity logging failed', {
        error: activityLogError,
        profileId: id,
        resetBy: auth.profile.id,
      });
    }

    let emailSent = false;
    let emailFailureReason: string | null = null;
    const recipientEmail = isManagedVirtualEmail(userProfile.email, userProfile.is_managed)
      ? userProfile.personal_email || null
      : userProfile.personal_email || userProfile.email;
    const emailEligible = Boolean(send_email && recipientEmail);

    if (send_email && recipientEmail) {
      const loginUrl = `${getAppBaseUrl()}/login`;
      const emailContent = generatePasswordResetEmail({
        firstName: userProfile.full_name || 'Người dùng',
        newPassword: new_password,
        loginUrl,
      });

      try {
        const emailResult = await sendEmail({
          to: recipientEmail,
          subject: '[BH-EDU] Mật khẩu tài khoản của bạn đã được đặt lại',
          ...emailContent,
        });
        emailSent = emailResult.success;
        emailFailureReason = emailResult.success ? null : emailResult.reason;
      } catch (emailError) {
        emailFailureReason =
          emailError instanceof Error ? emailError.message : 'Unknown email delivery error';
      }

      if (!emailSent) {
        logger.warn('Password reset succeeded but notification email failed', {
          profileId: id,
          reason: emailFailureReason,
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: emailEligible
        ? emailSent
          ? 'Password reset successfully. Notification email sent.'
          : 'Password reset successfully, but the notification email could not be sent.'
        : 'Password reset successfully.',
      email_requested: send_email,
      email_sent: emailSent,
      new_password: new_password, // Return to admin for on-screen display
    });
  } catch (error) {
    logger.error('Error in POST /api/admin/users/[id]/reset-password', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
