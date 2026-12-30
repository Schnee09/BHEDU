import { createLazyService } from './lazyService';

/**
 * User Service - Core logic for user and profile management
 *
 * MIGRATED TO INSTANCE-BASED (Phase 2/Architecture v5.0)
 */

import { createServiceClient } from '@/lib/supabase/server';
import { AuthorizationError, NotFoundError, ValidationError } from '@/lib/api/errors';
import type { CreateUserInput, UpdateUserInput } from '@/lib/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';
import { studentService } from './studentService';
import { teacherService } from './teacherService';
import { isAtLeast, UserRole } from '@/lib/auth/core';
import { generateWelcomeEmail, sendEmail } from '@/lib/email/emailService';
import { generateUserEmailSlug, splitFullName, formatVietnameseName } from '@/lib/utils/names';
import { generateStudentCode } from '@/lib/students/studentCode';
import { logger } from '@/lib/logger';
import { assertAssignableCustomRole } from '@/lib/auth/roleAssignment';
import { getAppBaseUrl } from '@/lib/config/appUrl';

const MANAGED_DOMAINS = [
  '@bhedu.vn',
  '@id.bhedu.vn',
  '@student.bhedu.vn',
  '@teacher.bhedu.vn',
  '@tutor.bhedu.vn',
  '@parent.bhedu.vn',
  '@staff.bhedu.vn',
  '@admin.bhedu.vn',
  '@fake.bhedu.vn',
];

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  first_name: string;
  last_name: string;
  role: string;
  phone?: string;
  is_active: boolean;
  is_managed: boolean;
  personal_email?: string;
  created_at: string;
  // ... other fields
}

export class UserService {
  private supabase: SupabaseClient;

  constructor(supabase?: SupabaseClient) {
    this.supabase = supabase || createServiceClient();
  }

  /**
   * Creates a new user in Auth and Profile with automatic generation support
   */
  async createUser(input: CreateUserInput, currentUserRole: string, createdBy?: string) {
    await assertAssignableCustomRole({
      serviceClient: this.supabase,
      actorId: createdBy,
      actorRole: currentUserRole,
      requestedRole: input.role,
    });

    // 1. Role Escalation / Protection Logic
    if (
      ['owner', 'super_admin'].includes(input.role as string) &&
      currentUserRole !== 'super_admin'
    ) {
      throw new AuthorizationError('Chỉ quản trị viên cấp cao mới có thể tạo tài khoản này');
    }

    if (
      ['admin', 'staff'].includes(input.role as string) &&
      !['owner', 'super_admin'].includes(currentUserRole) &&
      !isAtLeast(currentUserRole as UserRole, 'admin')
    ) {
      throw new AuthorizationError('Bạn không có quyền tạo tài khoản với vai trò này');
    }

    // 2. Pre-processing & Auto-generation

    // Handle Names
    let firstName = input.first_name || '';
    let lastName = input.last_name || '';
    const fullName =
      input.full_name ||
      (firstName && lastName ? `${lastName} ${firstName}`.trim() : firstName || lastName);

    if (!firstName || !lastName) {
      const split = splitFullName(fullName);
      firstName = firstName || split.first_name;
      lastName = lastName || split.last_name;
    }

    // Handle Student Code
    let studentCode = input.student_code;
    if (input.role === 'student') {
      if (!studentCode) {
        studentCode = await generateStudentCode(this.supabase);
      } else {
        // Normalize 2-digit year format (e.g. HS261234 -> HS20261234)
        const shortMatch = studentCode.trim().match(/^HS(\d{2})(\d{4})$/i);
        if (shortMatch) {
          studentCode = `HS20${shortMatch[1]}${shortMatch[2]}`;
        } else {
          studentCode = studentCode.trim();
        }
      }
    }

    // Handle Email
    let email = input.email;
    if (!email) {
      if (input.role === 'student') {
        email = `${studentCode?.toLowerCase()}@student.bhedu.vn`;
      } else {
        const domain = input.role === 'parent' ? '@parent.bhedu.vn' : '@bhedu.vn';
        const slug = generateUserEmailSlug(fullName);
        let candidate = `${slug}${domain}`;
        let counter = 1;
        while (true) {
          const { data: exists } = await this.supabase
            .from('profiles')
            .select('id')
            .eq('email', candidate)
            .maybeSingle();
          if (!exists) break;
          counter++;
          candidate = `${slug}${counter}${domain}`;
        }
        email = candidate;
      }
    }

    // Handle Password
    const password = input.password || Math.random().toString(36).slice(-10) + 'A1!';

    // 3. Create Auth User
    const { data: authData, error: authError } = await this.supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        provisioned_by_admin: true,
      },
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        role: input.role,
        personal_email: input.personal_email,
        student_id: input.student_id,
        student_code: studentCode,
        grade_level: input.grade_level,
        department: input.department,
        teacher_type: input.teacher_type,
        specialization: input.specialization,
        hourly_rate: input.hourly_rate,
      },
    });

    if (authError || !authData.user) {
      console.error('Auth creation failed:', authError);
      let errorMsg = authError?.message || 'Không thể tạo tài khoản người dùng';
      const lower = errorMsg.toLowerCase();
      if (lower.includes('already been registered') || lower.includes('already registered')) {
        errorMsg = `Email hoặc tài khoản "${email}" đã tồn tại trong hệ thống. Vui lòng chọn email hoặc mã truy cập khác.`;
      } else if (lower.includes('at least 6 characters')) {
        errorMsg = 'Mật khẩu phải có độ dài tối thiểu 6 ký tự.';
      } else if (lower.includes('valid email')) {
        errorMsg = 'Địa chỉ email không hợp lệ. Vui lòng kiểm tra lại cấu trúc email.';
      }
      throw new ValidationError(errorMsg);
    }

    const userId = authData.user.id;

    try {
      // 4. Determine if managed
      const isManaged =
        input.is_managed !== undefined
          ? Boolean(input.is_managed)
          : MANAGED_DOMAINS.some((domain) => email.toLowerCase().endsWith(domain)) ||
            email.toLowerCase().endsWith('bhedu.vn');
      const isStudent = input.role === 'student';
      const isTeacherOrTutor = input.role === 'teacher' || input.role === 'tutor';
      const isStaffOrAdmin = ['admin', 'owner', 'super_admin', 'staff'].includes(
        input.role as string
      );

      // 5. Upsert Profile (trigger auto-creates it, but we upsert to handle race conditions)
      const { data: profile, error: profileError } = await this.supabase
        .from('profiles')
        .upsert(
          {
            user_id: userId,
            first_name: firstName,
            last_name: lastName,
            full_name: fullName,
            email: email,
            role: input.role,
            phone: input.phone,
            is_active: input.is_active ?? input.status === 'active',
            is_managed: isManaged,
            created_by: createdBy,
            notes: input.notes,
            address: input.address,
            photo_url: input.photo_url,
            date_of_birth: input.date_of_birth,
            gender: input.gender,
            emergency_contact: input.emergency_contact,
            enrollment_date: isStudent ? input.enrollment_date : null,
            status: input.status,
            student_id: isStudent ? input.student_id : null,
            student_code: isStudent ? studentCode : null,
            teacher_code: isTeacherOrTutor ? input.teacher_code || null : null,
            grade_level: isStudent ? input.grade_level : null,
            department: isTeacherOrTutor || isStaffOrAdmin ? input.department : null,
            personal_email: input.personal_email,
          },
          {
            onConflict: 'user_id',
            ignoreDuplicates: false,
          }
        )
        .select()
        .single();

      if (profileError) {
        console.error('Profile upsert failed:', {
          error: profileError,
          userId,
          email,
          role: input.role,
          attemptedData: {
            user_id: userId,
            email,
            role: input.role,
            full_name: fullName,
          },
        });

        // Provide more specific error message
        let errorMsg = profileError.message || 'Lỗi lưu thông tin hồ sơ';
        if (
          profileError.code === '23505' ||
          errorMsg.includes('unique constraint') ||
          errorMsg.includes('duplicate key')
        ) {
          if (errorMsg.includes('student_code')) {
            errorMsg = `Mã học sinh "${studentCode}" đã tồn tại trong hệ thống. Vui lòng chọn mã khác.`;
          } else if (errorMsg.includes('teacher_code')) {
            errorMsg = `Mã giáo viên đã tồn tại trong hệ thống. Vui lòng chọn mã khác.`;
          } else if (errorMsg.includes('email')) {
            errorMsg = `Email "${email}" đã tồn tại trong hệ thống.`;
          } else {
            errorMsg = 'Dữ liệu bị trùng lặp (Email hoặc Mã định danh đã được sử dụng).';
          }
        } else if (profileError.code === 'PGRST116') {
          errorMsg = 'Không thể tạo hồ sơ người dùng trong cơ sở dữ liệu.';
        }

        throw new ValidationError(errorMsg);
      }

      // 6. Role-specific Synchronization (Use profile.id NOT userId)
      if (input.role === 'student') {
        await studentService.updateStudent(profile.id, {
          student_code: studentCode,
          grade_level: input.grade_level,
        });
      } else if (input.role === 'teacher' || input.role === 'tutor') {
        await teacherService.syncTeacherProfile(profile.id, {
          teacher_type: input.teacher_type || (input.role === 'tutor' ? 'tutor' : 'full_time'),
          department: input.department,
          specialization: input.specialization,
          teaching_subjects: input.teaching_subjects,
          hourly_rate: input.hourly_rate,
        });
      }

      // 7. Log activity
      try {
        const { error: activityError } = await this.supabase.from('user_activity_logs').insert({
          user_id: profile.id,
          action: 'user_created',
          description: `User created by ${currentUserRole}`,
          metadata: { created_by: createdBy, role: input.role },
        });
        if (activityError) throw activityError;
      } catch (activityError) {
        logger.warn('Failed to record user creation activity', { userId, activityError });
      }

      // 8. Send welcome email (Intelligent Routing)
      const isManagedEmail = MANAGED_DOMAINS.some((domain) => email.toLowerCase().endsWith(domain));

      const recipientEmail =
        isManagedEmail && input.personal_email
          ? input.personal_email
          : !isManagedEmail
            ? email
            : null;

      let emailSent = false;
      if (recipientEmail) {
        try {
          const loginUrl = `${getAppBaseUrl()}/login`;
          const emailContent = generateWelcomeEmail({
            firstName: firstName,
            email: email,
            password: password,
            role: input.role,
            loginUrl,
          });

          const emailResult = await sendEmail({
            to: recipientEmail,
            subject: 'Chào mừng đến với BH-EDU - Thông tin tài khoản của bạn',
            ...emailContent,
          });
          emailSent = Boolean(emailResult?.success);
        } catch (emailError) {
          logger.warn('Failed to send welcome email for created user', { userId, emailError });
        }
      }

      return {
        ...profile,
        tempPassword: password, // Return password for UI display
        email_sent: emailSent,
      };
    } catch (error) {
      const { error: cleanupProfileError } = await this.supabase
        .from('profiles')
        .delete()
        .eq('user_id', userId);
      if (cleanupProfileError) {
        logger.error('Failed to clean up profile after user provisioning error', {
          userId,
          cleanupProfileError,
        });
      } else {
        const { error: cleanupAuthError } = await this.supabase.auth.admin.deleteUser(userId);
        if (cleanupAuthError) {
          logger.error('Failed to clean up Auth account after user provisioning error', {
            userId,
            cleanupAuthError,
          });
        }
      }
      throw error;
    }
  }

  /**
   * Updates an existing user and their role-specific profiles
   */
  async updateUser(id: string, input: UpdateUserInput) {
    // 1. Update Core Profile
    let firstName = input.first_name;
    let lastName = input.last_name;
    let fullName = (input as any).full_name;

    if (fullName) {
      fullName = fullName.trim();
      const split = splitFullName(fullName);
      firstName = firstName || split.first_name;
      lastName = lastName || split.last_name;
    } else if (firstName || lastName) {
      fullName = formatVietnameseName(firstName, lastName);
    }

    const updatePayload: Record<string, any> = {
      first_name: firstName,
      last_name: lastName,
      full_name: fullName,
      phone: input.phone,
      is_active: input.is_active,
      notes: input.notes,
      personal_email: input.personal_email,
    };

    if (input.is_managed !== undefined) {
      updatePayload.is_managed = input.is_managed;
    }

    if (input.role) {
      updatePayload.role = input.role;
    }

    if (input.role === 'student') {
      updatePayload.student_id = input.student_id;
      updatePayload.student_code = input.student_code;
      updatePayload.grade_level = input.grade_level;
    } else if (input.role === 'teacher' || input.role === 'tutor') {
      updatePayload.department = input.department;
      if (input.teacher_code) updatePayload.teacher_code = input.teacher_code;
      updatePayload.grade_level = null; // Clear mismatched student grade_level
    } else if (['admin', 'owner', 'super_admin', 'staff'].includes(input.role as string)) {
      updatePayload.department = input.department;
      updatePayload.grade_level = null;
    } else if (input.role === 'parent') {
      updatePayload.grade_level = null;
      updatePayload.department = null;
    }

    const { data: profile, error: profileError } = await this.supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single();

    if (profileError) {
      throw new Error('Không thể cập nhật hồ sơ');
    }

    // Sync Auth metadata if role changed
    if (input.role) {
      try {
        const authUserId = profile.user_id || id;
        const { error: authError } = await this.supabase.auth.admin.updateUserById(authUserId, {
          user_metadata: { role: input.role },
        });
        if (authError) throw authError;
      } catch (authErr) {
        logger.warn('Failed to sync auth user metadata role on updateUser', {
          id,
          role: input.role,
          authErr,
        });
        throw new Error('Không thể đồng bộ vai trò đăng nhập. Vui lòng thử lại.');
      }
    }

    // 2. Role-specific updates
    if (profile.role === 'student') {
      if (input.student_code !== undefined || input.grade_level !== undefined) {
        const studentProfilePayload: Record<string, any> = { profile_id: id };
        if (input.student_code !== undefined)
          studentProfilePayload.student_code = input.student_code;
        if (input.grade_level !== undefined) studentProfilePayload.grade_level = input.grade_level;

        const { error: studentProfileError } = await this.supabase
          .from('student_profiles')
          .upsert(studentProfilePayload, { onConflict: 'profile_id' });
        if (studentProfileError) {
          throw new Error('Không thể cập nhật thông tin học sinh');
        }
      }
    } else if (profile.role === 'teacher' || profile.role === 'tutor') {
      await teacherService.syncTeacherProfile(id, {
        teacher_type: input.teacher_type,
        department: input.department,
        specialization: input.specialization,
        teaching_subjects: input.teaching_subjects,
        hourly_rate: input.hourly_rate,
      });
    }

    return profile;
  }

  /**
   * Deletes a user permanently from Auth and Profile
   */
  async deleteUser(id: string) {
    // 1. Get user to check role (protection)
    const { data: user, error: fetchError } = await this.supabase
      .from('profiles')
      .select('role, user_id')
      .eq('id', id)
      .single();

    if (fetchError || !user) {
      throw new NotFoundError('Không tìm thấy người dùng');
    }

    // 2. Delete the business profile first. Related profile and operational data use
    // ON DELETE CASCADE, so this remains one database operation and must succeed before
    // the login account is removed.
    const { error: profileDeleteError } = await this.supabase
      .from('profiles')
      .delete()
      .eq('id', id);
    if (profileDeleteError) {
      throw profileDeleteError;
    }

    // 3. Remove the Auth account only after the business data was deleted successfully.
    if (user.user_id) {
      const { error: authError } = await this.supabase.auth.admin.deleteUser(user.user_id);
      if (authError) {
        throw authError;
      }
    }
  }

  /**
   * Updates an existing user's profile and linked data
   */
  async updateProfile(id: string, input: any) {
    return this.updateUser(id, input as UpdateUserInput);
  }

  // ============================================================
  // STATIC METHODS FOR BACKWARD COMPATIBILITY
  // ============================================================

  static async createUser(input: CreateUserInput, currentUserRole: string, createdBy?: string) {
    return userService.createUser(input, currentUserRole, createdBy);
  }

  static async updateUser(id: string, input: UpdateUserInput) {
    return userService.updateUser(id, input);
  }

  static async updateProfile(id: string, input: any) {
    return userService.updateProfile(id, input);
  }
}

// Default singleton instance
export const userService = createLazyService(() => new UserService());
