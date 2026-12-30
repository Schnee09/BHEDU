import { NextResponse } from 'next/server';
import { apiSuccess, createGetHandler } from '@/lib/api';
import { createServiceClient } from '@/lib/supabase/server';
import { ReportsRepository } from '@/lib/repositories/ReportsRepository';
import { canAccessClass } from '@/lib/auth/classAccess';
import { ValidationError } from '@/lib/api/errors';
import { parseBoundedInteger } from '@/lib/api/queryParams';
import { encodeCsvRow } from '@/lib/export/csv';
import { getCurrentDateOnly } from '@/lib/enrollments/effectiveDates';
import { calculateConductFromCounts } from '@/lib/attendance/rate';

export const dynamic = 'force-dynamic';

export const GET = createGetHandler(
  { permission: 'attendance.reports' },
  async ({ request, user }) => {
    const url = new URL(request.url);
    const format = url.searchParams.get('format') || 'json';
    const dateFrom = url.searchParams.get('date_from') || undefined;
    const dateTo = url.searchParams.get('date_to') || undefined;
    const academicYearId = url.searchParams.get('academic_year_id') || undefined;
    const classId = url.searchParams.get('class_id') || undefined;
    const courseId = url.searchParams.get('subject_id') || undefined;
    const limit = parseBoundedInteger(url.searchParams.get('limit'), {
      defaultValue: 5_000,
      min: 100,
      max: 10_000,
    });

    const supabase = createServiceClient();

    const isManagement = ['super_admin', 'owner', 'admin', 'staff'].includes(user.role);
    if (!isManagement) {
      if (!classId) {
        throw new ValidationError('class_id is required for class-scoped attendance reports');
      }
      if (!(await canAccessClass(supabase, { id: user.id, role: user.role }, classId))) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
    }

    const repository = new ReportsRepository(supabase);

    const result = await repository.getAttendanceReport({
      dateFrom,
      dateTo,
      academicYearId,
      classId,
      courseId,
      limit,
    });

    if ((result as any).note) {
      return apiSuccess([], { note: (result as any).note });
    }

    const rows = result.data as any[];

    // Processing
    const processed = rows.map((r: any) => ({
      id: r.id,
      date: r.date,
      status: r.status,
      notes: r.remarks || '',
      student_id: r.student_id || '',
      student_name: r.student?.full_name || '',
      class_id: r.class_id || '',
      class_name: r.class?.name || '',
    }));

    // Aggregates
    const total = processed.length;
    const present = processed.filter((p: any) => p.status === 'present').length;
    const absent = processed.filter((p: any) => p.status === 'absent').length;
    const late = processed.filter((p: any) => p.status === 'late').length;
    const excused = processed.filter((p: any) => p.status === 'excused').length;
    const overallConduct = calculateConductFromCounts({ present, late, excused, absent });

    const classAccumulator = new Map<
      string,
      {
        class_id: string;
        class_name: string;
        present: number;
        late: number;
        excused: number;
        absent: number;
      }
    >();
    const studentAccumulator = new Map<
      string,
      {
        student_id: string;
        student_name: string;
        class_name: string;
        present: number;
        late: number;
        excused: number;
        absent: number;
      }
    >();

    for (const row of processed) {
      if (row.class_id) {
        const cls = classAccumulator.get(row.class_id) || {
          class_id: row.class_id,
          class_name: row.class_name || 'Lớp học',
          present: 0,
          late: 0,
          excused: 0,
          absent: 0,
        };
        if (row.status === 'present') cls.present += 1;
        else if (row.status === 'late') cls.late += 1;
        else if (row.status === 'excused') cls.excused += 1;
        else if (row.status === 'absent') cls.absent += 1;
        classAccumulator.set(row.class_id, cls);
      }

      if (row.student_id) {
        const stu = studentAccumulator.get(row.student_id) || {
          student_id: row.student_id,
          student_name: row.student_name || 'Học sinh',
          class_name: row.class_name || '',
          present: 0,
          late: 0,
          excused: 0,
          absent: 0,
        };
        if (row.status === 'present') stu.present += 1;
        else if (row.status === 'late') stu.late += 1;
        else if (row.status === 'excused') stu.excused += 1;
        else if (row.status === 'absent') stu.absent += 1;
        studentAccumulator.set(row.student_id, stu);
      }
    }

    const by_class = Array.from(classAccumulator.values())
      .map((item) => {
        const totalCls = item.present + item.late + item.excused + item.absent;
        const conduct = calculateConductFromCounts(item);
        return {
          ...item,
          total: totalCls,
          attendance_rate: conduct.rate,
          conduct_score: conduct.score,
          conduct_label: conduct.labelVi,
        };
      })
      .sort((a, b) => (a.conduct_score ?? 99) - (b.conduct_score ?? 99));

    const at_risk_students = Array.from(studentAccumulator.values())
      .map((item) => {
        const totalStu = item.present + item.late + item.excused + item.absent;
        const conduct = calculateConductFromCounts(item);
        return {
          ...item,
          total: totalStu,
          attendance_rate: conduct.rate,
          conduct_score: conduct.score,
          conduct_label: conduct.labelVi,
        };
      })
      .filter(
        (item) => (item.conduct_score !== null && item.conduct_score < 6.5) || item.absent >= 2
      )
      .sort((a, b) => (a.conduct_score ?? 99) - (b.conduct_score ?? 99))
      .slice(0, 20);

    const aggregates = {
      total,
      present,
      absent,
      late,
      excused,
      attendance_rate: overallConduct.rate,
      conduct_score: overallConduct.score,
      conduct_label: overallConduct.labelVi,
      conduct_standing: overallConduct.standing,
      by_class,
      at_risk_students,
    };

    if (format === 'csv') {
      const headers = [
        'student_id',
        'student_name',
        'class_id',
        'class_name',
        'date',
        'status',
        'notes',
      ];

      const STREAM_THRESHOLD = 2000;

      if (processed.length > STREAM_THRESHOLD) {
        try {
          const jobParams = {
            filters: { dateFrom, dateTo, academicYearId, classId, courseId },
            headers,
            requestedAt: new Date().toISOString(),
            rowCount: processed.length,
          };

          const { data: job } = await supabase
            .from('report_exports')
            .insert({
              type: 'attendance',
              params: jobParams,
              status: 'pending',
              requested_by: user.id,
            })
            .select('id')
            .single();

          if (job) {
            return NextResponse.json({ success: true, jobId: job.id });
          }
        } catch (e) {
          console.error('Failed to enqueue job', e);
        }
      }

      const csvRows = processed.map((p: any) => [
        p.student_id,
        (p.student_name || '').replace(/"/g, '""'),
        p.class_id,
        (p.class_name || '').replace(/"/g, '""'),
        p.date,
        p.status,
        (p.notes || '').replace(/"/g, '""'),
      ]);

      const csv = [headers.join(','), ...csvRows.map(encodeCsvRow)].join('\n');

      const res = new NextResponse(csv, { status: 200 });
      res.headers.set('Content-Type', 'text/csv; charset=utf-8');
      res.headers.set(
        'Content-Disposition',
        `attachment; filename="attendance_report_${getCurrentDateOnly()}.csv"`
      );
      return res;
    }

    return apiSuccess(processed, { aggregates });
  }
);
