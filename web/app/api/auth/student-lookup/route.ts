import { NextResponse } from 'next/server';
import { apiSuccess, createApiHandler } from '@/lib/api/apiHandler';
import { checkRateLimitDistributed, rateLimitConfigs } from '@/lib/auth/rateLimit';
import { studentLookupSchema } from '@/lib/schemas';
import { studentService } from '@/lib/services/studentService';

export const POST = createApiHandler(
  {
    permission: 'parent.link_student',
    bodySchema: studentLookupSchema,
  },
  async ({ body, user }) => {
    const rateCheck = await checkRateLimitDistributed(
      `student-lookup:${user.id}`,
      rateLimitConfigs.authStrict
    );
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: 'Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau.' },
        { status: 429 }
      );
    }

    const student = await studentService.getStudentByCode(body.student_code);
    return apiSuccess({
      id: student.id,
      full_name: student.full_name,
      student_code: student.student_code,
      role: 'student',
    });
  }
);
