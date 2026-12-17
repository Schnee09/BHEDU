import { buildTongHopDryRunPreview, rollbackTongHopBatch } from '@/lib/imports/tongHopImporter';
import type { TongHopParsedWorkbook } from '@/lib/imports/tongHopParser';

function makeQuery(result: { data: unknown; error: unknown }) {
  const q: Record<string, jest.Mock> = {};
  q.select = jest.fn(() => q);
  q.eq = jest.fn(() => q);
  q.in = jest.fn(() => q);
  q.is = jest.fn(() => q);
  q.limit = jest.fn(() => q);
  q.maybeSingle = jest.fn().mockResolvedValue(result);
  q.then = jest.fn((resolve) => Promise.resolve(result).then(resolve));
  return q;
}

describe('tongHopImporter dry-run and rollback', () => {
  it('groups parents by phone, distinguishes siblings, and skips already imported enrollments', async () => {
    const parsed: TongHopParsedWorkbook = {
      fileHash: 'abc',
      availableClasses: [],
      availableTeachers: ['Cô Nguyệt'],
      appliedFilters: { classCodes: ['12L1'], teacherNames: [] },
      classes: [
        {
          rowNumber: 5,
          classCode: '12L1',
          systemKey: '2627-12L01',
          academicYear: '2026-2027',
          subjectName: 'Vật lý',
          gradeLevel: '12',
          teacherDisplayName: 'Cô Nguyệt',
          teacherLookupKey: 'nguyệt',
          currentName: '12',
          proposedName: '12L1',
          scheduleLabel: 'T3-5 17:00-18:30',
          daysOfWeek: [1, 3],
          startTime: '17:00',
          endTime: '18:30',
          status: 'active',
          rawStatus: 'Đang hoạt động',
        },
      ],
      students: [
        {
          rowNumber: 5,
          rawCode: 'HS260001',
          studentCode: 'HS20260001',
          legacyCode: 'HS260001',
          fullName: 'Nguyễn An',
          phone: '0909111222',
          rawPhone: '0909111222',
          zaloName: 'Phụ huynh An-Bình',
          nationalId: null,
          address: null,
          school: null,
          sheetWarning: null,
        },
        {
          rowNumber: 6,
          rawCode: 'HS260002',
          studentCode: 'HS20260002',
          legacyCode: 'HS260002',
          fullName: 'Nguyễn Bình',
          phone: '0909111222',
          rawPhone: '0909111222',
          zaloName: null,
          nationalId: null,
          address: null,
          school: null,
          sheetWarning: null,
        },
      ],
      enrollments: [
        {
          rowNumber: 5,
          rawStudentCode: 'HS260001',
          studentCode: 'HS20260001',
          studentName: 'Nguyễn An',
          classCode: '12L1',
          teacherDisplayName: 'Cô Nguyệt',
          enrollmentDate: '2026-06-01',
          endDate: null,
          rawStatus: 'Đang học',
          mappedStatus: 'enrolled',
          notes: null,
        },
        {
          rowNumber: 6,
          rawStudentCode: 'HS260002',
          studentCode: 'HS20260002',
          studentName: 'Nguyễn Bình',
          classCode: '12L1',
          teacherDisplayName: 'Cô Nguyệt',
          enrollmentDate: '2026-06-01',
          endDate: null,
          rawStatus: 'Đang học',
          mappedStatus: 'enrolled',
          notes: null,
        },
      ],
      issues: [],
      inFileDuplicateGroups: [],
      financePreview: {
        hasFinanceSheets: false,
        approvedInvoiceCount: 0,
        unapprovedInvoiceCount: 0,
        totalApprovedTuition: 0,
        confirmedPaymentCount: 0,
        totalConfirmedCollected: 0,
        estimatedOutstanding: 0,
      },
    };

    let profileCall = 0;
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'academic_years')
          return makeQuery({
            data: [{ id: 'ay-1', name: '2026-2027', is_current: true }],
            error: null,
          });
        if (table === 'subjects')
          return makeQuery({ data: [{ id: 'sub-1', name: 'Vật lý', code: 'LY' }], error: null });
        if (table === 'profiles') {
          profileCall += 1;
          if (profileCall === 1) return makeQuery({ data: [], error: null }); // teachers
          if (profileCall === 2) {
            return makeQuery({
              data: [
                {
                  id: 'stu-1',
                  full_name: 'Nguyễn An',
                  student_code: 'HS20260001',
                  student_id: null,
                  phone: '0909111222',
                  email: 'hs20260001@student.bhedu.vn',
                  personal_email: null,
                  grade_level: '12',
                  status: 'active',
                },
              ],
              error: null,
            });
          }
          return makeQuery({ data: [], error: null }); // parents
        }
        if (table === 'classes') return makeQuery({ data: [], error: null });
        if (table === 'timetable_slots') return makeQuery({ data: [], error: null });
        if (table === 'enrollments') {
          return makeQuery({
            data: [
              {
                id: 'enr-1',
                student_id: 'stu-1',
                class_id: 'cls-other',
                status: 'enrolled',
                enrollment_date: '2026-06-01',
                end_date: null,
                source_system: 'tong_hop_hp',
                source_key: '12L1:HS20260001:2026-06-01',
              },
            ],
            error: null,
          });
        }
        return makeQuery({ data: [], error: null });
      }),
    };

    const preview = await buildTongHopDryRunPreview(supabase as never, parsed);

    expect(preview.summary).toMatchObject({
      teachersToCreate: 1,
      classesToCreate: 1,
      slotsToCreate: 2,
      studentsToCreate: 1,
      studentsToReuse: 1,
      parentsToCreate: 1,
      enrollmentsToCreate: 1,
      enrollmentsToReuse: 1,
      canExecute: true,
    });
    expect(preview.parents[0]!.studentCodes).toEqual(['HS20260001', 'HS20260002']);
    expect(preview.duplicateWarnings[0]!.isLikelySibling).toBe(true);
  });

  it('blocks rollback if imported classes already accumulated invoices, attendance, or grades', async () => {
    const manifest = {
      version: 1,
      fileHash: 'abc',
      fileName: 'test.xlsx',
      filters: { classCodes: ['12L1'], teacherNames: [] },
      createdTeacherProfileIds: [],
      createdTeacherAuthUserIds: [],
      createdClassIds: ['cls-1'],
      createdTimetableSlotIds: [],
      createdStudentProfileIds: [],
      createdStudentAuthUserIds: [],
      createdParentProfileIds: [],
      createdParentAuthUserIds: [],
      createdParentLinkIds: [],
      createdEnrollmentIds: [],
      reusedCounts: {
        teachers: 0,
        classes: 0,
        timetableSlots: 0,
        students: 0,
        parents: 0,
        parentLinks: 0,
        enrollments: 0,
      },
    };
    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'import_logs') {
          return makeQuery({
            data: {
              id: 'batch-1',
              status: 'completed',
              import_type: 'tong_hop_catalog',
              error_summary: JSON.stringify(manifest),
            },
            error: null,
          });
        }
        if (table === 'invoices') return makeQuery({ data: [{ id: 'inv-1' }], error: null });
        return makeQuery({ data: [], error: null });
      }),
    };

    await expect(rollbackTongHopBatch(supabase as never, 'batch-1', 'admin-1')).rejects.toThrow(
      'đã phát sinh hóa đơn'
    );
  });
});
