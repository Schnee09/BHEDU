import { apiSuccess, createApiHandler, createGetHandler } from '@/lib/api/apiHandler';
import { ValidationError } from '@/lib/api/errors';
import { gradeService } from '@/lib/services/gradeService';
import { EvaluationType } from '@/lib/grades/types';
import { logger } from '@/lib/logger';
import { createServiceClient } from '@/lib/supabase/server';
import { canAccessClass } from '@/lib/auth/classAccess';
import { AuthorizationError } from '@/lib/api/errors';
import { normalizeGradeSemester } from '@/lib/grades/semester';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { notifyGradeUpdates } from '@/lib/notifications/academicAlerts';
import { z } from 'zod';

const gradeValueSchema = z.number().min(0).max(10).nullable().optional();
const vietnameseGradeEntrySchema = z.object({
  class_id: z.string().min(1),
  subject_code: z.string().trim().min(1).max(50),
  semester: z.string().min(1),
  students: z
    .array(
      z.object({
        student_id: z.string().min(1),
        grades: z.object({
          [EvaluationType.MIDTERM]: gradeValueSchema,
          [EvaluationType.FINAL]: gradeValueSchema,
        }),
      })
    )
    .min(1)
    .max(1000),
});

// GET: Fetch students with their grades for a specific class, subject, and semester
export const GET = createGetHandler(
  { permission: 'grades.view' },
  async ({ searchParams, user }) => {
    const classId = searchParams.get('class_id') || searchParams.get('classId');
    const subjectCode = searchParams.get('subject_code') || searchParams.get('subjectCode');
    const semesterStr = searchParams.get('semester');
    const semester = normalizeGradeSemester(semesterStr);

    if (!classId || !semester || semester === 'final') {
      throw new ValidationError('Missing or invalid classId or semester');
    }

    const targetSubjectCode = subjectCode;
    if (!targetSubjectCode) {
      throw new ValidationError('subject_code is required');
    }

    const supabase = createServiceClient();
    if (!(await canAccessClass(supabase, { id: user.id, role: user.role }, classId))) {
      throw new AuthorizationError('Bạn không có quyền xem điểm của lớp này');
    }

    const students = await gradeService.getGrades(classId, targetSubjectCode, semester as any);

    // Map back to the structure expected by the frontend
    const mappedStudents = students.map((s) => ({
      id: s.student_id,
      student_code: s.student_code,
      full_name: s.full_name,
      grades: {
        [EvaluationType.MIDTERM]: s.midterm,
        [EvaluationType.FINAL]: s.final,
        average: s.average,
        // Legacy fields (null for now as we transition to Midterm/Final only)
        oral: null,
        fifteen_min: null,
        one_period: null,
      },
    }));

    return apiSuccess({ students: mappedStudents });
  }
);

// POST: Save grades for multiple students
export const POST = createApiHandler(
  {
    permission: 'grades.entry',
    bodySchema: vietnameseGradeEntrySchema,
  },
  async ({ body, user }) => {
    const { class_id, subject_code, semester, students } = body;
    const normalizedSemester = normalizeGradeSemester(semester);

    if (!normalizedSemester || normalizedSemester === 'final') {
      throw new ValidationError('Invalid request data');
    }

    const targetSubjectCode = subject_code;
    if (!targetSubjectCode) {
      throw new ValidationError('subject_code is required');
    }

    const supabase = createServiceClient();
    if (!(await canAccessClass(supabase, { id: user.id, role: user.role }, class_id))) {
      throw new AuthorizationError('Bạn không có quyền nhập điểm cho lớp này');
    }

    const studentIds = [...new Set(students.map((student) => student.student_id))];
    const today = getCurrentDateOnly();

    const { data: classRow } = await supabase
      .from('classes')
      .select('academic_year_id')
      .eq('id', class_id)
      .maybeSingle();

    let periodStart: string | null = null;
    let periodEnd: string | null = null;
    if (classRow?.academic_year_id) {
      const { data: academicYear } = await supabase
        .from('academic_years')
        .select('start_date, end_date')
        .eq('id', classRow.academic_year_id)
        .maybeSingle();
      if (academicYear?.start_date && academicYear?.end_date) {
        periodStart = academicYear.start_date;
        periodEnd = academicYear.end_date;
      }
    }

    let enrollmentQuery = supabase
      .from('enrollments')
      .select('student_id')
      .eq('class_id', class_id)
      .in('student_id', studentIds);

    if (periodStart && periodEnd) {
      enrollmentQuery = enrollmentQuery
        .lte('enrollment_date', periodEnd)
        .or(`end_date.is.null,end_date.gte.${periodStart}`)
        .is('deleted_at', null);
    } else {
      enrollmentQuery = enrollmentQuery.lte('enrollment_date', today).is('deleted_at', null);
    }

    const { data: enrollments, error: enrollmentError } = await enrollmentQuery;

    if (enrollmentError) {
      logger.error('Failed to verify class enrollments before saving Vietnamese grades', {
        enrollmentError,
        classId: class_id,
      });
      throw new Error('Failed to verify class enrollments');
    }

    const enrolledStudentIds = new Set((enrollments || []).map((row) => row.student_id));
    if (studentIds.some((studentId) => !enrolledStudentIds.has(studentId))) {
      throw new ValidationError('Có học sinh không thuộc lớp hoặc đã kết thúc ghi danh');
    }

    const result = await gradeService.saveGrades({
      class_id,
      subject_code: targetSubjectCode,
      semester: normalizedSemester,
      gradedBy: user.id,
      students: students.map((s) => ({
        student_id: s.student_id,
        grades: {
          [EvaluationType.MIDTERM]: s.grades?.[EvaluationType.MIDTERM],
          [EvaluationType.FINAL]: s.grades?.[EvaluationType.FINAL],
        },
      })),
    });

    logger.info('Grades updated via modernized API', {
      classId: class_id,
      subjectCode: targetSubjectCode,
      count: result.count,
    });

    const gradeEntries = students.flatMap((s) => [
      {
        student_id: s.student_id,
        component_type: EvaluationType.MIDTERM,
        score: s.grades?.[EvaluationType.MIDTERM] ?? null,
      },
      {
        student_id: s.student_id,
        component_type: EvaluationType.FINAL,
        score: s.grades?.[EvaluationType.FINAL] ?? null,
      },
    ]);
    await notifyGradeUpdates({
      classId: class_id,
      subjectCode: targetSubjectCode,
      semester: normalizedSemester,
      entries: gradeEntries,
    });

    return apiSuccess({
      message: 'Grades saved successfully',
      count: result.count,
    });
  }
);
