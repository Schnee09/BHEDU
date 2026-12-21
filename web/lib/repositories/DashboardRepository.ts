import { BaseRepository } from './base';
import { calculateAttendanceRate } from '@/lib/attendance/rate';
import { UserRole } from '@/lib/auth/core';
import {
  addDaysToDateOnly,
  getCurrentDateOnly,
  isEnrollmentEffectiveOn,
} from '@/lib/enrollments/effectiveDates';
import { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllPages } from '@/lib/supabase/paginate';

export interface DashboardStats {
  totalStudents: number;
  totalTeachers: number;
  totalClasses: number;
  totalAssignments: number;
  attendanceToday: number;
  averageGPA?: number;
  attendanceRate?: number;
  passRate?: number;
}

export interface ActivityLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: any;
  created_at: string;
  full_name: string | null;
  photo_url: string | null;
}

export class DashboardRepository extends BaseRepository<any, any, any> {
  protected readonly tableName = 'audit_logs';
  protected readonly primaryKey = 'id';

  constructor(supabase: SupabaseClient) {
    super(supabase);
  }

  /**
   * Get basic counts for the dashboard
   */
  async getBasicStats(role: UserRole, profileId: string): Promise<DashboardStats> {
    const today = getCurrentDateOnly();

    // Determine visibility
    const isStaff = role === 'super_admin' || role === 'owner' || role === 'admin';
    const isStudent = role === 'student';

    let studentClassIds: string[] = [];
    if (isStudent) {
      const { data, error } = await this.supabase
        .from('enrollments')
        .select('class_id')
        .eq('student_id', profileId)
        .in('status', ['enrolled'])
        .lte('enrollment_date', today)
        .or(`end_date.is.null,end_date.gte.${today}`)
        .is('deleted_at', null);
      if (error) {
        throw new Error(`Failed to resolve student dashboard classes: ${error.message}`);
      }
      studentClassIds = [...new Set((data || []).map((e: any) => e.class_id as string))];
    }

    const [
      studentsCount,
      teachersCount,
      classesCount,
      assignmentsCount,
      attendanceCount,
      schoolMetricsRpc,
    ] = await Promise.all([
      // 1. Total Students
      this.supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'student')
        .is('deleted_at', null),

      // 2. Total Teachers
      this.supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'teacher')
        .is('deleted_at', null),

      // 3. Classes (role-based)
      isStaff
        ? this.supabase
            .from('classes')
            .select('id', {
              count: 'exact',
              head: true,
            })
            .is('deleted_at', null)
        : isStudent
          ? studentClassIds.length > 0
            ? this.supabase
                .from('classes')
                .select('id', {
                  count: 'exact',
                  head: true,
                })
                .in('id', studentClassIds)
                .is('deleted_at', null)
            : Promise.resolve({ count: 0 })
          : this.supabase
              .from('classes')
              .select('id', {
                count: 'exact',
                head: true,
              })
              .eq('teacher_id', profileId)
              .is('deleted_at', null),

      // 4. Assignments (role-based)
      this.getAssignmentCount(isStaff, isStudent, profileId, studentClassIds),

      // 5. Attendance Today
      isStudent
        ? this.supabase
            .from('attendance')
            .select('id', { count: 'exact', head: true })
            .eq('date', today)
            .eq('student_id', profileId)
            .is('deleted_at', null)
        : this.supabase
            .from('attendance')
            .select('id', { count: 'exact', head: true })
            .eq('date', today)
            .is('deleted_at', null),

      // 6. Global Analytics from RPC (only needed for Staff/Teachers)
      isStaff || role === 'teacher'
        ? this.supabase.rpc('get_school_metrics')
        : Promise.resolve({ data: null }),
    ]);

    const failedQuery = [
      ['student count', studentsCount],
      ['teacher count', teachersCount],
      ['class count', classesCount],
      ['attendance count', attendanceCount],
      ['school metrics', schoolMetricsRpc],
    ].find(([, result]) => (result as { error?: unknown } | undefined)?.error);
    if (failedQuery) {
      const [label, result] = failedQuery as [string, { error: { message: string } }];
      throw new Error(`Failed to fetch dashboard ${label}: ${result.error.message}`);
    }

    const schoolMetrics =
      schoolMetricsRpc && Array.isArray(schoolMetricsRpc?.data) && schoolMetricsRpc.data.length > 0
        ? schoolMetricsRpc.data[0]
        : null;

    return {
      totalStudents: studentsCount?.count || 0,
      totalTeachers: teachersCount?.count || 0,
      totalClasses: classesCount?.count || 0,
      totalAssignments: assignmentsCount?.count || 0,
      attendanceToday: attendanceCount?.count || 0,
      averageGPA: schoolMetrics ? parseFloat(schoolMetrics.average_gpa) : undefined,
      attendanceRate: schoolMetrics ? parseFloat(schoolMetrics.attendance_rate) : undefined,
      passRate: schoolMetrics ? parseFloat(schoolMetrics.pass_rate) : undefined,
    };
  }

  /**
   * Get recent system activity logs with filtering and pagination
   */
  async getRecentActivity(
    limit: number,
    role: UserRole,
    profileId: string,
    filters: { action?: string; entityType?: string; offset?: number } = {}
  ): Promise<{ items: ActivityLog[]; total: number }> {
    let query = this.supabase
      .from('audit_logs')
      .select(
        `
        id,
        action,
        resource_type,
        resource_id,
        new_data,
        old_data,
        created_at,
        profiles (full_name, photo_url)
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    // Non-admin roles only see their own activity
    if (role !== 'super_admin' && role !== 'admin') {
      query = query.eq('user_id', profileId);
    }

    // Apply filters
    if (filters.action) {
      query = query.eq('action', filters.action);
    }
    if (filters.entityType) {
      query = query.eq('resource_type', filters.entityType);
    }

    // Pagination
    const offset = filters.offset || 0;
    query = query.range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      throw new Error(`Failed to fetch activity logs: ${error.message}`);
    }

    const items = (data || []).map((item: any) => ({
      id: item.id,
      action: item.action,
      entity_type: item.resource_type,
      entity_id: item.resource_id,
      metadata: item.new_data || item.old_data || {},
      created_at: item.created_at,
      full_name: item.profiles?.full_name || null,
      photo_url: item.profiles?.photo_url || null,
    }));

    return { items, total: count || 0 };
  }

  private async getAssignmentCount(
    isStaff: boolean,
    isStudent: boolean,
    profileId: string,
    studentClassIds: string[] = []
  ): Promise<{ count: number }> {
    if (isStaff) {
      const { count, error } = await this.supabase
        .from('assignments')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null);
      if (error) throw new Error(`Failed to count assignments: ${error.message}`);
      return { count: count || 0 };
    }

    if (isStudent) {
      if (studentClassIds.length === 0) return { count: 0 };
      const { count, error } = await this.supabase
        .from('assignments')
        .select('id', { count: 'exact', head: true })
        .in('class_id', studentClassIds)
        .is('deleted_at', null);
      if (error) throw new Error(`Failed to count assignments: ${error.message}`);
      return { count: count || 0 };
    }

    // For teachers, we need to join through classes
    const { data: teacherClasses, error: classError } = await this.supabase
      .from('classes')
      .select('id')
      .eq('teacher_id', profileId)
      .is('deleted_at', null);
    if (classError) {
      throw new Error(`Failed to resolve teacher dashboard classes: ${classError.message}`);
    }

    const classIds = teacherClasses?.map((c: any) => c.id) || [];
    if (classIds.length === 0) return { count: 0 };

    const { count, error } = await this.supabase
      .from('assignments')
      .select('id', { count: 'exact', head: true })
      .in('class_id', classIds)
      .is('deleted_at', null);
    if (error) throw new Error(`Failed to count assignments: ${error.message}`);

    return { count: count || 0 };
  }

  /**
   * Get teacher-specific dashboard stats
   */
  async getTeacherStats(teacherId: string): Promise<{
    myClassCount: number;
    myStudentCount: number;
    myClassesAvgGPA: number;
    todayAttendanceMarked: boolean;
    todaySlotsCount: number;
  }> {
    const today = getCurrentDateOnly();
    const jsDay = new Date(`${today}T00:00:00Z`).getUTCDay();
    const dayIndex = jsDay === 0 ? 6 : jsDay - 1;

    // 1. Get class list
    const { data: classesData, error: classesError } = await this.supabase
      .from('classes')
      .select('id')
      .eq('teacher_id', teacherId);
    if (classesError) {
      throw new Error(`Failed to fetch teacher classes: ${classesError.message}`);
    }

    const classIds = classesData?.map((c: any) => c.id) || [];
    const myClassCount = classIds.length;

    // 2. Student count (unique students enrolled in these classes)
    let myStudentCount = 0;
    if (myClassCount > 0) {
      const { data: enrollmentsData, error: enrollmentsError } = await this.supabase
        .from('enrollments')
        .select('student_id')
        .in('class_id', classIds)
        .in('status', ['enrolled'])
        .lte('enrollment_date', today)
        .or(`end_date.is.null,end_date.gte.${today}`)
        .is('deleted_at', null);
      if (enrollmentsError) {
        throw new Error(`Failed to fetch teacher students: ${enrollmentsError.message}`);
      }
      const studentIds = enrollmentsData?.map((e: any) => e.student_id) || [];
      myStudentCount = new Set(studentIds).size;
    }

    // 3. Average GPA
    let myClassesAvgGPA = 0;
    const { data: classAverages, error: classAveragesError } = await this.supabase.rpc(
      'get_class_averages',
      {
        p_teacher_id: teacherId,
      }
    );
    if (classAveragesError) {
      throw new Error(`Failed to fetch teacher grade averages: ${classAveragesError.message}`);
    }
    if (classAverages && classAverages.length > 0) {
      const sum = classAverages.reduce(
        (acc: number, item: any) => acc + (parseFloat(item.average_gpa) || 0),
        0
      );
      myClassesAvgGPA = parseFloat((sum / classAverages.length).toFixed(2));
    }

    // 4. Attendance Today marked
    let todayAttendanceMarked = false;
    if (myClassCount > 0) {
      const { count, error: attendanceError } = await this.supabase
        .from('attendance')
        .select('id', { count: 'exact', head: true })
        .eq('date', today)
        .in('class_id', classIds)
        .is('deleted_at', null);
      if (attendanceError) {
        throw new Error(`Failed to fetch teacher attendance: ${attendanceError.message}`);
      }
      todayAttendanceMarked = (count || 0) > 0;
    }

    // 5. Today's slots count
    const { count: slotsCount, error: slotsError } = await this.supabase
      .from('timetable_slots')
      .select('id', { count: 'exact', head: true })
      .eq('teacher_id', teacherId)
      .eq('day_of_week', dayIndex)
      .is('deleted_at', null);
    if (slotsError) {
      throw new Error(`Failed to fetch teacher timetable: ${slotsError.message}`);
    }

    const todaySlotsCount = slotsCount || 0;

    return {
      myClassCount,
      myStudentCount,
      myClassesAvgGPA,
      todayAttendanceMarked,
      todaySlotsCount,
    };
  }

  /**
   * Get student-specific dashboard stats
   */
  async getStudentStats(studentId: string): Promise<{
    gpa: number;
    rank: number;
    totalRanked: number;
    attendanceRate: number | null;
    totalClasses: number;
    upcomingAssignments: number;
    upcomingAssignmentsList: any[];
    trend: 'up' | 'down' | 'stable';
  }> {
    const todayStr = getCurrentDateOnly();

    // 1. Get GPA and Rank from rankings
    const { data: rankings, error: rankingsError } = await this.supabase.rpc(
      'get_student_rankings',
      { p_limit: 1000 }
    );
    if (rankingsError) {
      throw new Error(`Failed to fetch student rankings: ${rankingsError.message}`);
    }
    const myRank = rankings?.find((r: any) => r.student_id === studentId);

    const gpa = myRank ? parseFloat(myRank.average) : 0;
    const rank = myRank ? parseInt(myRank.rank) : 0;
    const totalRanked = rankings?.length || 0;

    // 2. Total classes enrolled
    const { data: enrollments, error: enrollmentsError } = await this.supabase
      .from('enrollments')
      .select('class_id')
      .eq('student_id', studentId)
      .in('status', ['enrolled'])
      .lte('enrollment_date', todayStr)
      .or(`end_date.is.null,end_date.gte.${todayStr}`)
      .is('deleted_at', null);
    if (enrollmentsError) {
      throw new Error(`Failed to fetch student enrollments: ${enrollmentsError.message}`);
    }
    const classIds = [...new Set((enrollments || []).map((e: any) => e.class_id as string))];
    const totalClasses = classIds.length;

    // 3. Attendance rate
    const { data: attData, error: attendanceError } = await this.supabase
      .from('attendance')
      .select('status')
      .eq('student_id', studentId)
      .is('deleted_at', null);
    if (attendanceError) {
      throw new Error(`Failed to fetch student attendance: ${attendanceError.message}`);
    }

    const attendanceRate = calculateAttendanceRate(
      (attData || []).map((record: { status: string }) => record.status)
    );

    // 4. Upcoming assignments due in 7 days
    const sevenDaysLaterStr = addDaysToDateOnly(todayStr, 7);

    let upcomingAssignmentsCount = 0;
    let upcomingAssignmentsList: any[] = [];
    if (classIds.length > 0) {
      const {
        data: assignments,
        error: assignmentsError,
        count: assignmentsCount,
      } = await this.supabase
        .from('assignments')
        .select(
          `
          id,
          title,
          due_date,
          class:classes(
            name,
            subject:subjects(name, code)
          )
        `,
          { count: 'exact' }
        )
        .in('class_id', classIds)
        .gte('due_date', todayStr)
        .lte('due_date', sevenDaysLaterStr)
        .order('due_date', { ascending: true })
        .limit(5);
      if (assignmentsError) {
        throw new Error(`Failed to fetch upcoming assignments: ${assignmentsError.message}`);
      }

      upcomingAssignmentsList = (assignments || []).map((a: any) => ({
        id: a.id,
        title: a.title,
        dueDate: a.due_date,
        className: a.class?.name || '',
        subjectName: a.class?.subject?.name || '',
        subjectCode: a.class?.subject?.code || '',
      }));
      upcomingAssignmentsCount = assignmentsCount || 0;
    }

    // 5. Trend
    const { data: recentGrades, error: recentGradesError } = await this.supabase
      .from('grades')
      .select('score, created_at')
      .eq('student_id', studentId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(5);
    if (recentGradesError) {
      throw new Error(`Failed to fetch recent grades: ${recentGradesError.message}`);
    }

    let trend: 'up' | 'down' | 'stable' = 'stable';
    if (recentGrades && recentGrades.length >= 3) {
      const scores = recentGrades.map((g: any) => parseFloat(g.score) || 0);
      const score0 = scores[0] ?? 0;
      const score1 = scores[1] ?? score0;
      const recentAvg = (score0 + score1) / 2;
      const olderAvg =
        scores.slice(2).reduce((sum: number, s: number) => sum + s, 0) / scores.slice(2).length;
      if (recentAvg > olderAvg + 0.1) {
        trend = 'up';
      } else if (recentAvg < olderAvg - 0.1) {
        trend = 'down';
      }
    }

    return {
      gpa,
      rank,
      totalRanked,
      attendanceRate,
      totalClasses,
      upcomingAssignments: upcomingAssignmentsCount,
      upcomingAssignmentsList,
      trend,
    };
  }

  /**
   * Get strategic dashboard statistics for Owner role
   */
  async getOwnerStats(): Promise<{
    studentsCount: number;
    studentGrowth: { name: string; count: number }[];
    classesCount: number;
    classUtilization: {
      classId: string;
      className: string;
      teacherName: string;
      subjectName: string;
      studentCount: number;
      maxCapacity: number;
      utilizationRate: number;
    }[];
    teachersCount: number;
    tutorsCount: number;
    announcements: {
      total: number;
      published: number;
      draft: number;
    };
  }> {
    const today = getCurrentDateOnly();

    // Run all 5 independent owner dashboard queries concurrently
    const [studentsSettled, classesRes, announcementsRes, teachersRes, tutorsRes] =
      await Promise.all([
        // 1. Get Student Profiles count and creation date across all pages (avoid 1,000-row cap)
        fetchAllPages<{ created_at: string | null; is_active: boolean | null }>((from, to) =>
          this.supabase
            .from('profiles')
            .select('created_at, is_active')
            .eq('role', 'student')
            .is('deleted_at', null)
            .order('id', { ascending: true })
            .range(from, to)
        ).then(
          (data) => ({ data, error: null as string | null }),
          (err) => ({ data: null as null, error: err instanceof Error ? err.message : String(err) })
        ),
        // 2. Get classes list with capacity and enrolled count
        this.supabase
          .from('classes')
          .select(
            `
        id,
        name,
        max_capacity,
        capacity,
        teacher:profiles!classes_teacher_id_fkey(full_name),
        subject:subjects(name),
        enrollments(id, student_id, status, enrollment_date, end_date, deleted_at)
      `
          )
          .is('deleted_at', null),
        // 3. Get announcements
        this.supabase.from('announcements').select('is_published'),
        // 4. Get exact count of teachers
        this.supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'teacher')
          .is('deleted_at', null),
        // 5. Get exact count of tutors
        this.supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'tutor')
          .is('deleted_at', null),
      ]);

    if (studentsSettled.error !== null) {
      throw new Error(`Failed to fetch owner student metrics: ${studentsSettled.error}`);
    }
    const studentsData = studentsSettled.data || [];

    if (classesRes.error) {
      throw new Error(`Failed to fetch owner class metrics: ${classesRes.error.message}`);
    }
    const classesData = classesRes.data;

    if (announcementsRes.error) {
      throw new Error(
        `Failed to fetch owner announcement metrics: ${announcementsRes.error.message}`
      );
    }
    const announcementsData = announcementsRes.data;

    if (teachersRes.error) {
      throw new Error(`Failed to fetch owner teacher metrics: ${teachersRes.error.message}`);
    }
    const teachersCount = teachersRes.count;

    if (tutorsRes.error) {
      throw new Error(`Failed to fetch owner tutor metrics: ${tutorsRes.error.message}`);
    }
    const tutorsCount = tutorsRes.count;

    // STUDENT GROWTH TREND
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        name: `T${d.getMonth() + 1}`,
      });
    }

    const growthMap: Record<string, number> = {};
    months.forEach((m) => {
      growthMap[m.key] = 0;
    });

    studentsData?.forEach((stud: any) => {
      if (!stud.created_at) return;
      const date = new Date(stud.created_at);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (growthMap[key] !== undefined) {
        growthMap[key]++;
      }
    });

    let cumulativeStudents =
      studentsData?.filter((s: any) => {
        if (!s.created_at) return false;
        const date = new Date(s.created_at);
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
        return date < sixMonthsAgo;
      }).length || 0;

    const studentGrowth = months.map((m) => {
      cumulativeStudents += growthMap[m.key] || 0;
      return {
        name: m.name,
        count: cumulativeStudents,
      };
    });

    // CLASS UTILIZATION
    const classUtilization = (classesData || []).map((cls: any) => {
      const activeEnrollments =
        cls.enrollments?.filter(
          (enrollment: any) =>
            !enrollment.deleted_at &&
            ['enrolled', 'active'].includes(enrollment.status) &&
            isEnrollmentEffectiveOn(enrollment, today)
        ) || [];
      const studentCount = new Set(
        activeEnrollments.map((enrollment: any) => enrollment.student_id)
      ).size;
      const maxCapacity = cls.max_capacity || cls.capacity || 12;
      const utilizationRate =
        maxCapacity > 0 ? parseFloat(((studentCount / maxCapacity) * 100).toFixed(1)) : 0;

      return {
        classId: cls.id,
        className: cls.name,
        teacherName: cls.teacher?.full_name || 'Chưa phân công',
        subjectName: cls.subject?.name || 'Khác',
        studentCount,
        maxCapacity,
        utilizationRate,
      };
    });

    // ANNOUNCEMENTS
    const totalAnnouncements = announcementsData?.length || 0;
    const publishedAnnouncements =
      announcementsData?.filter((a: any) => a.is_published).length || 0;
    const draftAnnouncements = totalAnnouncements - publishedAnnouncements;

    return {
      studentsCount: studentsData?.length || 0,
      studentGrowth,
      classesCount: classesData?.length || 0,
      classUtilization,
      teachersCount: teachersCount || 0,
      tutorsCount: tutorsCount || 0,
      announcements: {
        total: totalAnnouncements,
        published: publishedAnnouncements,
        draft: draftAnnouncements,
      },
    };
  }
}
