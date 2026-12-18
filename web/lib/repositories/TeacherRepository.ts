import { SupabaseClient } from '@supabase/supabase-js';
import { BaseRepository, PaginatedResult } from './base';
import { sanitizePostgrestSearch } from '@/lib/api/queryParams';

export interface Teacher {
  id: string;
  user_id: string | null;
  email: string;
  full_name: string;
  role: 'teacher' | 'staff' | 'tutor';
  phone: string | null;
  address: string | null;
  date_of_birth: string | null;
  is_active: boolean;
  teacher_type: 'full_time' | 'part_time' | 'tutor';
  department: string | null;
  specialization: string | null;
  hourly_rate: number | null;
  teacher_code: string | null;
  class_count: number;
}

export interface TeacherFilters {
  search?: string;
  include_staff?: boolean;
  teacher_type?: 'full_time' | 'part_time' | 'tutor' | 'all';
  page?: number;
  limit?: number;
}

export class TeacherRepository extends BaseRepository<any, any, any> {
  protected override readonly tableName = 'profiles';
  protected override readonly primaryKey = 'id';
  protected override readonly useSoftDelete = true;

  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  /**
   * Find teachers with stats (class counts)
   */
  async findTeachersWithStats(filters: TeacherFilters = {}): Promise<PaginatedResult<Teacher>> {
    const page = filters.page || 1;
    const pageSize = filters.limit || 20;
    const start = (page - 1) * pageSize;
    const end = start + pageSize - 1;

    const roles = filters.include_staff ? ['teacher', 'staff', 'tutor'] : ['teacher', 'tutor'];

    let query = this.supabase
      .from(this.tableName)
      .select(
        `
        *,
        teacher_profiles (
          teacher_type,
          department,
          specialization
        )
      `,
        { count: 'exact' }
      )
      .in('role', roles);

    if (this.useSoftDelete && typeof (query as any).is === 'function') {
      query = query.is('deleted_at', null);
    }

    const safeSearch = sanitizePostgrestSearch(filters.search);
    if (safeSearch) {
      query = query.or(
        `full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,teacher_code.ilike.%${safeSearch}%`
      );
    }

    if (filters.teacher_type && filters.teacher_type !== 'all') {
      // Note: Supabase filtering on joined tables can be tricky in some versions
      // We might need to filter in JS if the RPC/View isn't available
      // But let's try the standard approach first
      query = query.filter('teacher_profiles.teacher_type', 'eq', filters.teacher_type);
    }

    const { data, error, count } = await query
      .order('role', { ascending: true })
      .order('full_name', { ascending: true })
      .range(start, end);

    if (error) {
      throw new Error(`Failed to fetch teachers: ${error.message}`);
    }

    // Fetch all class assignments in one query. The previous implementation
    // issued one count query per teacher, making this endpoint increasingly
    // expensive as the page size grew.
    const teacherIds = (data || []).map((item: any) => item.id);
    const classCounts = new Map<string, number>();

    if (teacherIds.length > 0) {
      let classQuery = this.supabase
        .from('classes')
        .select('teacher_id')
        .in('teacher_id', teacherIds);

      if (typeof (classQuery as any).is === 'function') {
        classQuery = (classQuery as any).is('deleted_at', null);
      }

      const { data: assignedClasses, error: classError } = await classQuery;

      if (classError) {
        throw new Error(`Failed to fetch teacher class counts: ${classError.message}`);
      }

      for (const assignedClass of assignedClasses || []) {
        if (!assignedClass.teacher_id) continue;
        classCounts.set(
          assignedClass.teacher_id,
          (classCounts.get(assignedClass.teacher_id) || 0) + 1
        );
      }
    }

    const teachersWithStats = (data || []).map((item: any) => {
      const profile = item.teacher_profiles?.[0] || {};

      return {
        ...item,
        ...profile,
        class_count: classCounts.get(item.id) || 0,
      } as Teacher;
    });

    return {
      data: teachersWithStats,
      total: count || 0,
      page,
      pageSize,
      totalPages: Math.ceil((count || 0) / pageSize),
    };
  }

  /**
   * Find a single teacher with their classes
   */
  async findDetailById(id: string) {
    const { data: teacher, error } = await this.supabase
      .from(this.tableName)
      .select(
        `
        *,
        teacher_profiles (*)
      `
      )
      .eq('id', id)
      .single();

    if (error || !teacher) return null;

    const { data: classes } = await this.supabase
      .from('classes')
      .select(
        `
        *,
        academic_year:academic_years(id, name, status),
        enrollments:enrollments(count)
      `
      )
      .eq('teacher_id', id)
      .order('academic_year_id', { ascending: false });

    const activeClasses = (classes || []).filter((c) => c.status === 'active');
    const totalStudents = (classes || []).reduce((sum, cls) => {
      const count = (cls.enrollments as any)?.[0]?.count || 0;
      return sum + count;
    }, 0);

    return {
      ...teacher,
      teacher_profile: teacher.teacher_profiles?.[0] || null,
      classes: classes || [],
      statistics: {
        total_classes: classes?.length || 0,
        active_classes: activeClasses.length,
        total_students: totalStudents,
      },
    };
  }
}
