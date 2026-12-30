/**
 * @jest-environment node
 */
import { POST } from '@/app/api/grades/vietnamese-entry/route';
import { gradeService } from '@/lib/services/gradeService';
import { EvaluationType } from '@/lib/grades/types';
import { canAccessClass } from '@/lib/auth/classAccess';
import { createServiceClient } from '@/lib/supabase/server';

jest.mock('@/lib/services/gradeService', () => ({
  gradeService: {
    saveGrades: jest.fn(),
  },
}));
jest.mock('@/lib/auth/classAccess', () => ({ canAccessClass: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

// Mock auth guard to bypass 401
jest.mock('@/lib/auth/guard', () => ({
  getAuthContext: jest.fn().mockResolvedValue({
    authorized: true,
    profile: { id: 'mock-user-id', email: 'test@example.com' },
    role: 'teacher', // valid role for the endpoint
  }),
}));

jest.mock('@/lib/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
  },
  logRequest: jest.fn(),
  logResponse: jest.fn(),
}));

describe('POST /api/grades/vietnamese-entry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (canAccessClass as jest.Mock).mockResolvedValue(true);
    const enrollmentQuery: any = {};
    for (const method of ['select', 'eq', 'in', 'lte', 'or']) {
      enrollmentQuery[method] = jest.fn(() => enrollmentQuery);
    }
    enrollmentQuery.is = jest.fn().mockResolvedValue({
      data: [{ student_id: 'student-123' }],
      error: null,
    });
    const classQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { academic_year_id: null }, error: null }),
    };
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => (table === 'classes' ? classQuery : enrollmentQuery)),
    } as never);
  });

  const createMockRequest = (body: any) => {
    const req: any = new Request('http://localhost/api/grades/vietnamese-entry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    req.nextUrl = {
      pathname: '/api/grades/vietnamese-entry',
      searchParams: new URLSearchParams(),
    };
    return req;
  };

  it('rejects invalid array or missing items', async () => {
    const req = createMockRequest({ class_id: 'class-1' });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false); // apiHandler returns { success: false, error: ... }
  });

  it('calls gradeService.saveGrades with properly mapped data', async () => {
    (gradeService.saveGrades as jest.Mock).mockResolvedValue({ count: 1 });

    const req = createMockRequest({
      class_id: 'class-123',
      subject_code: 'MAT101',
      semester: '2026-2027-HK1',
      students: [
        {
          student_id: 'student-123',
          grades: {
            [EvaluationType.MIDTERM]: 8.5,
            [EvaluationType.FINAL]: 9.0,
          },
        },
      ],
    });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    expect(gradeService.saveGrades).toHaveBeenCalledWith({
      class_id: 'class-123',
      subject_code: 'MAT101', // provided subject_code
      semester: '1',
      gradedBy: 'mock-user-id',
      students: [
        {
          student_id: 'student-123',
          grades: {
            [EvaluationType.MIDTERM]: 8.5,
            [EvaluationType.FINAL]: 9.0,
          },
        },
      ],
    });
  });

  it('rejects grade entry for a class outside the teacher assignment', async () => {
    (canAccessClass as jest.Mock).mockResolvedValue(false);
    const req = createMockRequest({
      class_id: 'class-123',
      subject_code: 'MAT101',
      semester: 'HK1',
      students: [
        {
          student_id: 'student-123',
          grades: { [EvaluationType.MIDTERM]: 8.5 },
        },
      ],
    });

    const res: any = await POST(req, { params: Promise.resolve({}) } as any);

    expect(res.status).toBe(403);
    expect(gradeService.saveGrades).not.toHaveBeenCalled();
  });

  it('rejects grade entry for a student who is not enrolled in the class', async () => {
    const enrollmentQuery: any = {};
    for (const method of ['select', 'eq', 'in', 'lte', 'or']) {
      enrollmentQuery[method] = jest.fn(() => enrollmentQuery);
    }
    enrollmentQuery.is = jest.fn().mockResolvedValue({ data: [], error: null });
    const classQuery: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({ data: { academic_year_id: null }, error: null }),
    };
    jest.mocked(createServiceClient).mockReturnValue({
      from: jest.fn((table: string) => (table === 'classes' ? classQuery : enrollmentQuery)),
    } as never);

    const req = createMockRequest({
      class_id: 'class-123',
      subject_code: 'MAT101',
      semester: 'HK1',
      students: [
        {
          student_id: 'student-123',
          grades: { [EvaluationType.MIDTERM]: 8.5 },
        },
      ],
    });

    const response: any = await POST(req, { params: Promise.resolve({}) } as any);

    expect(response.status).toBe(400);
    expect(gradeService.saveGrades).not.toHaveBeenCalled();
  });
});
