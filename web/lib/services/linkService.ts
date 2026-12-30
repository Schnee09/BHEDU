import { createLazyService } from './lazyService';

/**
 * Link Service - Business logic for parent-student relationship management
 *
 * Adheres to v5.0 Instance-based service pattern.
 */

import { createServiceClient } from '@/lib/supabase/server';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/api/errors';
import type {
  AdminCreateParentLinkInput,
  ParentStudentLinkInput,
  UpdateLinkStatusInput,
} from '@/lib/schemas';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ParentStudentLink {
  id: string;
  parent_id: string;
  student_id: string;
  relationship: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  updated_at: string;
  parent?: {
    full_name: string;
    email: string | null;
    phone: string | null;
  };
  student?: {
    full_name: string;
    student_code: string;
  };
}

export class LinkService {
  private supabase: SupabaseClient;

  constructor(supabase?: SupabaseClient) {
    this.supabase = supabase || createServiceClient();
  }

  /**
   * List all parent-student links with optional filters
   */
  async getLinks(filters?: {
    status?: string;
    parentId?: string;
    studentId?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = filters?.page || 1;
    const pageSize = filters?.pageSize || 20;
    const offset = (page - 1) * pageSize;

    let query = this.supabase.from('parent_student_links').select(
      `
        *,
        parent:profiles!parent_student_links_parent_id_fkey (
          full_name,
          email,
          phone
        ),
        student:profiles!parent_student_links_student_id_fkey (
          full_name,
          student_code
        )
      `,
      { count: 'exact' }
    );

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }

    if (filters?.parentId) {
      query = query.eq('parent_id', filters.parentId);
    }

    if (filters?.studentId) {
      query = query.eq('student_id', filters.studentId);
    }

    query = query.range(offset, offset + pageSize - 1).order('created_at', {
      ascending: false,
    });

    const { data, error, count } = await query;

    if (error) {
      console.error('Failed to fetch links:', error);
      throw new Error('Failed to fetch parent-student links');
    }

    return {
      links: data as any as ParentStudentLink[],
      total: count || 0,
      page,
      pageSize,
    };
  }

  /**
   * Request a new link between parent and student
   */
  async requestLink(input: ParentStudentLinkInput) {
    // Check if link already exists
    const { data: existing, error: existingError } = await this.supabase
      .from('parent_student_links')
      .select('id, status')
      .eq('parent_id', input.parent_id)
      .eq('student_id', input.student_id)
      .maybeSingle();

    if (existingError) {
      throw new Error(`Failed to verify existing parent-student link: ${existingError.message}`);
    }

    if (existing) {
      if (existing.status === 'pending') {
        throw new ValidationError('Yêu cầu kết nối đang chờ xử lý.');
      }
      if (existing.status === 'approved') {
        throw new ValidationError('Tài khoản đã được kết nối.');
      }
      // If rejected, allow re-requesting? (Assuming yes, updates to pending)
      const { data, error } = await this.supabase
        .from('parent_student_links')
        .update({
          status: 'pending',
          relationship: input.relationship,
          created_at: new Date().toISOString(), // Reset request time
          reviewed_at: null,
          reviewed_by: null,
          notes: null,
          rejection_reason: null,
        })
        .eq('id', existing.id)
        .select()
        .single();

      if (error) throw error;
      return data;
    }

    const { data, error } = await this.supabase
      .from('parent_student_links')
      .insert({
        parent_id: input.parent_id,
        student_id: input.student_id,
        relationship: input.relationship,
        status: input.status || 'pending',
      })
      .select()
      .single();

    if (error) {
      console.error('Failed to create link:', error);
      throw new Error('Không thể gửi yêu cầu kết nối');
    }

    return data;
  }

  /**
   * Create or immediately approve a direct parent-student link (admin/staff)
   */
  async createDirectLink(input: AdminCreateParentLinkInput, reviewedBy: string) {
    const { data: profiles, error: profilesError } = await this.supabase
      .from('profiles')
      .select('id, role')
      .in('id', [input.parent_id, input.student_id]);

    if (profilesError) {
      throw new Error(`Không thể xác minh tài khoản: ${profilesError.message}`);
    }

    const parentProfile = (profiles || []).find((p) => p.id === input.parent_id);
    const studentProfile = (profiles || []).find((p) => p.id === input.student_id);

    if (!parentProfile || parentProfile.role !== 'parent') {
      throw new ValidationError('Tài khoản phụ huynh không hợp lệ hoặc không tồn tại.');
    }
    if (!studentProfile || studentProfile.role !== 'student') {
      throw new ValidationError('Hồ sơ học sinh không hợp lệ hoặc không tồn tại.');
    }

    const { data: existing, error: existingError } = await this.supabase
      .from('parent_student_links')
      .select('id, status')
      .eq('parent_id', input.parent_id)
      .eq('student_id', input.student_id)
      .maybeSingle();

    if (existingError) {
      throw new Error(`Không thể kiểm tra liên kết hiện có: ${existingError.message}`);
    }

    if (existing?.status === 'approved') {
      throw new ConflictError('Phụ huynh đã được liên kết với học sinh này.');
    }

    const now = new Date().toISOString();
    const selectClause = `
        *,
        parent:profiles!parent_student_links_parent_id_fkey (id, full_name, email, phone),
        student:profiles!parent_student_links_student_id_fkey (id, full_name, student_code)
      `;

    if (existing) {
      const { data, error } = await this.supabase
        .from('parent_student_links')
        .update({
          status: 'approved',
          relationship: input.relationship || 'parent',
          reviewed_at: now,
          reviewed_by: reviewedBy,
          notes: input.notes ?? null,
          rejection_reason: null,
        })
        .eq('id', existing.id)
        .select(selectClause)
        .single();

      if (error) {
        throw new Error(`Không thể cập nhật liên kết phụ huynh: ${error.message}`);
      }
      return data;
    }

    const { data, error } = await this.supabase
      .from('parent_student_links')
      .insert({
        parent_id: input.parent_id,
        student_id: input.student_id,
        relationship: input.relationship || 'parent',
        status: 'approved',
        reviewed_at: now,
        reviewed_by: reviewedBy,
        notes: input.notes ?? null,
      })
      .select(selectClause)
      .single();

    if (error) {
      throw new Error(`Không thể tạo liên kết phụ huynh: ${error.message}`);
    }
    return data;
  }

  /**
   * Revoke an existing parent-student link (preserving audit history)
   */
  async revokeLink(id: string, reviewedBy: string) {
    const { data: currentLink, error: currentLinkError } = await this.supabase
      .from('parent_student_links')
      .select('id, status')
      .eq('id', id)
      .maybeSingle();

    if (currentLinkError) throw currentLinkError;
    if (!currentLink) throw new NotFoundError('Không tìm thấy liên kết phụ huynh');

    const { data, error } = await this.supabase
      .from('parent_student_links')
      .update({
        status: 'revoked',
        reviewed_at: new Date().toISOString(),
        reviewed_by: reviewedBy,
      })
      .eq('id', id)
      .select(
        `
        *,
        parent:profiles!parent_student_links_parent_id_fkey (id, full_name, email, phone),
        student:profiles!parent_student_links_student_id_fkey (id, full_name, student_code)
      `
      )
      .single();

    if (error) {
      throw new Error(`Không thể gỡ liên kết phụ huynh: ${error.message}`);
    }
    return data;
  }

  /**
   * Update link status (approve/reject)
   */
  async updateLinkStatus(input: UpdateLinkStatusInput, reviewedBy: string) {
    const { data: currentLink, error: currentLinkError } = await this.supabase
      .from('parent_student_links')
      .select('id, status')
      .eq('id', input.id)
      .maybeSingle();

    if (currentLinkError) throw currentLinkError;
    if (!currentLink) throw new NotFoundError('Không tìm thấy yêu cầu kết nối');
    if (currentLink.status !== 'pending') {
      throw new ValidationError('Chỉ có thể xử lý yêu cầu đang chờ duyệt.');
    }

    const { data, error } = await this.supabase
      .from('parent_student_links')
      .update({
        status: input.status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: reviewedBy,
        notes: input.notes,
        rejection_reason: input.status === 'rejected' ? input.notes : null,
      })
      .eq('id', input.id)
      .eq('status', 'pending')
      .select(
        `
        *,
        parent:profiles!parent_student_links_parent_id_fkey (full_name, email),
        student:profiles!parent_student_links_student_id_fkey (full_name)
      `
      )
      .maybeSingle();

    if (error) {
      console.error('Failed to update link status:', error);
      throw new Error('Không thể cập nhật trạng thái kết nối');
    }

    if (!data) {
      throw new ConflictError('Yêu cầu liên kết đã được người khác xử lý.');
    }

    return data;
  }

  /**
   * Get students linked to a specific parent
   */
  async getLinkedStudents(parentId: string) {
    const { data, error } = await this.supabase
      .from('parent_student_links')
      .select(
        `
        student:profiles!parent_student_links_student_id_fkey (
          id,
          full_name,
          student_code,
          grade_level
        )
      `
      )
      .eq('parent_id', parentId)
      .eq('status', 'approved');

    if (error) {
      console.error('Failed to fetch linked students:', error);
      throw new Error('Không thể tải danh sách học sinh liên kết');
    }

    return data.map((item) => item.student);
  }

  // ============================================================
  // STATIC METHODS FOR BACKWARD COMPATIBILITY
  // ============================================================

  static async getLinks(filters?: Parameters<LinkService['getLinks']>[0]) {
    return linkService.getLinks(filters);
  }

  static async requestLink(input: ParentStudentLinkInput) {
    return linkService.requestLink(input);
  }

  static async createDirectLink(input: AdminCreateParentLinkInput, reviewedBy: string) {
    return linkService.createDirectLink(input, reviewedBy);
  }

  static async revokeLink(id: string, reviewedBy: string) {
    return linkService.revokeLink(id, reviewedBy);
  }

  static async updateLinkStatus(input: UpdateLinkStatusInput, reviewedBy: string) {
    return linkService.updateLinkStatus(input, reviewedBy);
  }

  static async getLinkedStudents(parentId: string) {
    return linkService.getLinkedStudents(parentId);
  }
}

export const linkService = createLazyService(() => new LinkService());
