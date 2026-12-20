/**
 * @jest-environment node
 */
import { GET as getTranscript } from '@/app/api/students/[id]/transcript/route';
import { getAuthContext } from '@/lib/auth/guard';
import { canAccessStudent } from '@/lib/auth/classAccess';
import { createClientFromRequest, createServiceClient } from '@/lib/supabase/server';
import { settingsService } from '@/lib/services/settingsService';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessStudent: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({
  createClientFromRequest: jest.fn(),
  createServiceClient: jest.fn(),
}));
jest.mock('@/lib/services/settingsService', () => ({
  settingsService: { getAcademicContext: jest.fn() },
}));

function buildMockSupabase(gradesRows: Array<Record<string, unknown>>) {
  const makeQuery = (resolved: { data: unknown; error: unknown }) => {
    const query: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'order', 'limit', 'or']) {
      query[method] = jest.fn().mockReturnValue(query);
    }
    query.maybeSingle = jest.fn().mockResolvedValue(resolved);
    // Allow awaiting the query chain directly (grades, conduct, attendance, semesters)
    Object.assign(query, {
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        Promise.resolve(resolved).then(onFulfilled, onRejected),
    });
    return query;
  };

  return {
    from: jest.fn((table: string) => {
      if (table === 'profiles') {
        return makeQuery({
          data: {
            id: '11111111-1111-4111-8111-111111111111',
            full_name: 'Học sinh Test',
            student_code: 'HS20260001',
            role: 'student',
          },
          error: null,
        });
      }
      if (table === 'academic_years') {
        return makeQuery({
          data: {
            id: 'ay-1',
            name: '2026-2027',
            start_date: '2026-09-01',
            end_date: '2027-05-31',
          },
          error: null,
        });
      }
      if (table === 'enrollments') {
        return makeQuery({
          data: {
            class_id: 'class-1',
            classes: { id: 'class-1', name: '12A1', teacher: { full_name: 'Cô An' } },
          },
          error: null,
        });
      }
      if (table === 'grades') {
        return makeQuery({ data: gradesRows, error: null });
      }
      if (table === 'conduct_grades' || table === 'attendance' || table === 'semesters') {
        return makeQuery({ data: [], error: null });
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };
}

describe('GET /api/students/[id]/transcript gpa type', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAuthContext as jest.Mock).mockResolvedValue({
      authorized: true,
      profile: { id: '11111111-1111-4111-8111-111111111111' },
      role: 'student',
    });
    (canAccessStudent as jest.Mock).mockResolvedValue(true);
    (createServiceClient as jest.Mock).mockReturnValue({});
    (settingsService.getAcademicContext as jest.Mock).mockResolvedValue({
      academicYear: { id: 'ay-1', name: '2026-2027' },
      semester: { id: 'sem-1', name: 'Học kỳ 1', code: 'HK1' },
    });
  });

  it('returns numeric gpa matching TranscriptData when grades exist', async () => {
    (createClientFromRequest as jest.Mock).mockReturnValue(
      buildMockSupabase([
        {
          id: 'g1',
          score: 8.5,
          points_earned: null,
          component_type: 'midterm',
          semester: '1',
          academic_year_id: 'ay-1',
          subject: { id: 's1', name: 'Ngữ văn', code: 'VAN' },
        },
        {
          id: 'g2',
          score: 9.5,
          points_earned: null,
          component_type: 'final',
          semester: '1',
          academic_year_id: 'ay-1',
          subject: { id: 's1', name: 'Ngữ văn', code: 'VAN' },
        },
      ])
    );

    const response = await getTranscript(
      new Request(
        'http://localhost/api/students/11111111-1111-4111-8111-111111111111/transcript?academic_year_id=ay-1&semester=HK1'
      ),
      { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) }
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(typeof json.data.gpa).toBe('number');
    expect(json.data.gpa).toBe(9);
  });

  it('returns numeric 0 for gpa when student has no grades', async () => {
    (createClientFromRequest as jest.Mock).mockReturnValue(buildMockSupabase([]));

    const response = await getTranscript(
      new Request(
        'http://localhost/api/students/11111111-1111-4111-8111-111111111111/transcript?academic_year_id=ay-1&semester=HK1'
      ),
      { params: Promise.resolve({ id: '11111111-1111-4111-8111-111111111111' }) }
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(typeof json.data.gpa).toBe('number');
    expect(json.data.gpa).toBe(0);
  });
});
