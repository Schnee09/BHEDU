import { NextResponse } from 'next/server';
import { apiSuccess, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { ReportsRepository } from '@/lib/repositories/ReportsRepository';
import { AuthorizationError } from '@/lib/api/errors';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import { parseBoundedInteger } from '@/lib/api/queryParams';
import { encodeCsvRow } from '@/lib/export/csv';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';

export const dynamic = 'force-dynamic';

export const GET = createGetHandler(
  { permission: 'reports.center_view' },
  async ({ request, user }) => {
    const url = new URL(request.url);
    const format = url.searchParams.get('format') || 'json';
    const limit = parseBoundedInteger(url.searchParams.get('limit'), {
      defaultValue: 5_000,
      min: 100,
      max: 10_000,
    });

    const supabase = createServiceClient();
    const repository = new ReportsRepository(supabase);

    // CSV Export Flow
    if (format === 'csv') {
      const canExport = await resolveServerPermission(user.id, user.role, 'reports.export');
      if (!canExport) {
        throw new AuthorizationError('Bạn không có quyền xuất báo cáo học sinh.');
      }

      const students = await repository.getStudentsForExport(limit);

      const headers = ['ID', 'Full Name', 'Email', 'Phone', 'Grade Level', 'Status', 'Created At'];
      const rows = (students || []).map((s: any) => [
        s.id,
        s.full_name || '',
        s.email || '',
        s.phone || '',
        s.grade_level || '',
        s.status || '',
        s.created_at ? new Date(s.created_at).toISOString() : '',
      ]);

      const csv = [headers.join(','), ...rows.map(encodeCsvRow)].join('\n');

      const res = new NextResponse(csv, { status: 200 });
      res.headers.set('Content-Type', 'text/csv; charset=utf-8');
      res.headers.set(
        'Content-Disposition',
        `attachment; filename="students_report_${getCurrentDateOnly()}.csv"`
      );
      return res;
    }

    // JSON Demographics Flow
    const stats = await repository.getStudentDemographicsReport();
    return apiSuccess({
      total: stats.total,
      active: stats.active,
      inactive: stats.inactive,
      newThisMonth: stats.newThisMonth,
      byGrade: stats.byGrade,
      byGender: stats.byGender,
    });
  }
);
