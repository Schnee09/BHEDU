/**
 * @jest-environment node
 */
import { GET as getTutorStudents } from '@/app/api/tutor/students/route';
import { GET as getTutorDashboard } from '@/app/api/tutor/dashboard/route';
import { GET as getTeacherClasses } from '@/app/api/teacher/classes/route';
import { GET as getTeacherAttendance } from '@/app/api/teacher/attendance/route';
import { GET as getTeacherGrades } from '@/app/api/teacher/grades/route';
import { GET as getStudentClasses } from '@/app/api/student/classes/route';
import { GET as getStudentAttendance } from '@/app/api/student/attendance/route';
import { GET as getStudentGrades } from '@/app/api/student/grades/route';
import { GET as getParentLinks, POST as createParentLink } from '@/app/api/parent/links/route';
import { GET as getTeacherRecentGrades } from '@/app/api/teacher/grades/recent/route';
import { GET as getTeacherClassStudents } from '@/app/api/teacher/classes/[classId]/students/route';
import { GET as getChildRecentGrades } from '@/app/api/parent/child/[id]/grades-recent/route';
import { GET as getChildAttendanceToday } from '@/app/api/parent/child/[id]/attendance-today/route';
import { GET as getTeacherDashboard } from '@/app/api/teacher/dashboard/route';
import { GET as getStudentDashboard } from '@/app/api/student/dashboard/route';
import { GET as getChildSummary } from '@/app/api/parent/child/[id]/summary/route';
import { GET as getTeacherClassDetail } from '@/app/api/teacher/classes/[classId]/route';
import { getAuthContext } from '@/lib/auth/guard';
import { NextRequest } from 'next/server';

jest.mock('@/lib/auth/guard', () => ({ getAuthContext: jest.fn() }));
jest.mock('@/lib/supabase/server', () => ({ createServiceClient: jest.fn() }));

type Handler = (
  request: Request,
  context: { params: Promise<Record<string, string>> }
) => Promise<Response>;

const context = { params: Promise.resolve({}) };

describe('portal endpoint permissions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getAuthContext).mockResolvedValue({
      authorized: false,
      reason: 'Forbidden',
      profile: { id: 'user-1' },
      role: 'staff',
    } as Awaited<ReturnType<typeof getAuthContext>>);
  });

  it.each([
    ['tutor students', getTutorStudents, 'tutoring.sessions.view', 'GET'],
    ['tutor dashboard', getTutorDashboard, 'tutoring.sessions.view', 'GET'],
    ['teacher classes', getTeacherClasses, 'classes.view', 'GET'],
    ['teacher attendance', getTeacherAttendance, 'attendance.reports', 'GET'],
    ['teacher grades', getTeacherGrades, 'grades.view', 'GET'],
    ['student classes', getStudentClasses, 'classes.view', 'GET'],
    ['student attendance', getStudentAttendance, 'attendance.view', 'GET'],
    ['student grades', getStudentGrades, 'grades.view', 'GET'],
    ['parent links', getParentLinks, 'parent.view_students', 'GET'],
    ['parent link request', createParentLink, 'parent.link_student', 'POST'],
    ['teacher recent grades', getTeacherRecentGrades, 'grades.view', 'GET'],
    ['teacher class students', getTeacherClassStudents, 'classes.view', 'GET'],
    ['child recent grades', getChildRecentGrades, 'grades.view', 'GET'],
    ['child attendance today', getChildAttendanceToday, 'attendance.view', 'GET'],
    ['teacher dashboard', getTeacherDashboard, 'classes.view', 'GET'],
    ['student dashboard', getStudentDashboard, 'classes.view', 'GET'],
    ['child summary', getChildSummary, 'parent.view_students', 'GET'],
    ['teacher class detail', getTeacherClassDetail, 'classes.view', 'GET'],
  ] as const)(
    'requires the effective permission for %s',
    async (_name, handler, permission, method) => {
      const response = await (handler as Handler)(
        new NextRequest('http://localhost/api/portal', { method }),
        context
      );

      expect(response.status).toBe(403);
      expect(getAuthContext).toHaveBeenCalledWith(expect.any(Request), permission);
    }
  );
});
