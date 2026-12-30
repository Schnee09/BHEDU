import { EvaluationType } from '@/lib/grades/types';
import { GradeService } from '../gradeService';

jest.mock('@/lib/cache/cache', () => ({
  invalidateCache: jest.fn().mockResolvedValue(undefined),
  invalidateCacheByTag: jest.fn().mockResolvedValue(undefined),
}));

describe('GradeService.saveGrades', () => {
  it('persists academic_year_id from the class so grades appear on transcripts and report cards', async () => {
    const upsert = jest.fn().mockResolvedValue({ error: null });
    const subjectsQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: { id: 'subj-1' }, error: null }),
    };
    const classesQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { academic_year_id: 'ay-2026' },
        error: null,
      }),
    };
    const gradesQuery = { upsert };

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'subjects') return subjectsQuery;
        if (table === 'classes') return classesQuery;
        if (table === 'grades') return gradesQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    };

    const service = new GradeService(supabase as never);
    const result = await service.saveGrades({
      class_id: 'class-1',
      subject_code: 'van',
      semester: '1',
      students: [
        {
          student_id: 'student-1',
          grades: {
            [EvaluationType.MIDTERM]: 8.5,
            [EvaluationType.FINAL]: 9.5,
          },
        },
      ],
    });

    expect(result).toEqual({ success: true, count: 2 });
    expect(classesQuery.eq).toHaveBeenCalledWith('id', 'class-1');
    expect(upsert).toHaveBeenCalledWith(
      [
        {
          student_id: 'student-1',
          class_id: 'class-1',
          academic_year_id: 'ay-2026',
          subject_id: 'subj-1',
          semester: '1',
          component_type: EvaluationType.MIDTERM,
          score: 8.5,
          points_earned: 8.5,
          graded_at: expect.any(String),
          graded_by: null,
          deleted_at: null,
        },
        {
          student_id: 'student-1',
          class_id: 'class-1',
          academic_year_id: 'ay-2026',
          subject_id: 'subj-1',
          semester: '1',
          component_type: EvaluationType.FINAL,
          score: 9.5,
          points_earned: 9.5,
          graded_at: expect.any(String),
          graded_by: null,
          deleted_at: null,
        },
      ],
      { onConflict: 'student_id,class_id,subject_id,component_type,semester' }
    );
  });
});
