import {
  buildTongHopDryRunPreview,
  executeTongHopPilotImport,
  rollbackTongHopBatch,
} from '@/lib/imports/tongHopImporter';
import type { TongHopParsedWorkbook } from '@/lib/imports/tongHopParser';

function makeQuery(result: { data: unknown; error: unknown }) {
  const q: Record<string, jest.Mock> = {};
  q.select = jest.fn(() => q);
  q.eq = jest.fn(() => q);
  q.in = jest.fn(() => q);
  q.is = jest.fn(() => q);
  q.limit = jest.fn(() => q);
  q.range = jest.fn(() => q);
  q.maybeSingle = jest.fn().mockResolvedValue(result);
  q.single = jest.fn().mockResolvedValue(result);
  q.insert = jest.fn(() => q);
  q.update = jest.fn(() => q);
  q.delete = jest.fn(() => q);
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
      invoices: [
        {
          rowNumber: 5,
          itemCode: 'HP-202610-HS260001-12L1',
          billingMonth: '2026-10',
          billingPeriod: '2026-10-01',
          studentCode: 'HS20260001',
          rawStudentCode: 'HS260001',
          studentName: 'Nguyễn An',
          classCode: '12L1',
          teacherName: 'Cô Nguyệt',
          totalAmount: 1000000,
          paidAmount: 600000,
          remainingDebt: 400000,
          status: 'partial',
          note: null,
        },
        {
          rowNumber: 6,
          itemCode: 'HP-202610-HS260002-12L1',
          billingMonth: '2026-10',
          billingPeriod: '2026-10-01',
          studentCode: 'HS20260002',
          rawStudentCode: 'HS260002',
          studentName: 'Nguyễn Bình',
          classCode: '12L1',
          teacherName: 'Cô Nguyệt',
          totalAmount: 1000000,
          paidAmount: 0,
          remainingDebt: 1000000,
          status: 'pending',
          note: null,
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
        if (table === 'invoices') {
          return makeQuery({
            data: [
              {
                id: 'inv-existing',
                invoice_number: 'HP-202610-HS260001-12L1',
                student_id: 'stu-1',
                class_id: 'cls-1',
                billing_period: '2026-10-01',
                status: 'partial',
                total_amount: 1000000,
                paid_amount: 600000,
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
      invoicesToCreate: 1,
      invoicesToReuse: 1,
      openDebtCount: 2,
      totalRemainingDebt: 1400000,
      canExecute: true,
    });
    expect(preview.parents[0]!.studentCodes).toEqual(['HS20260001', 'HS20260002']);
    expect(preview.duplicateWarnings[0]!.isLikelySibling).toBe(true);
  });

  it('imports approved invoices when importInvoices=true and rolls back batch invoices cleanly', async () => {
    const parsed: TongHopParsedWorkbook = {
      fileHash: 'inv-hash',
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
          teacherLookupKey: 'nguyet',
          currentName: '12',
          proposedName: '12L1',
          scheduleLabel: null,
          daysOfWeek: [],
          startTime: null,
          endTime: null,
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
          phone: null,
          rawPhone: '',
          zaloName: null,
          nationalId: null,
          address: null,
          school: null,
          sheetWarning: null,
        },
      ],
      enrollments: [],
      invoices: [
        {
          rowNumber: 5,
          itemCode: 'HP-202612-HS260001-12L1',
          billingMonth: '2026-12',
          billingPeriod: '2026-12-01',
          studentCode: 'HS20260001',
          rawStudentCode: 'HS260001',
          studentName: 'Nguyễn An',
          classCode: '12L1',
          teacherName: 'Cô Nguyệt',
          totalAmount: 1200000,
          paidAmount: 200000,
          remainingDebt: 1000000,
          status: 'partial',
          note: null,
        },
      ],
      issues: [],
      inFileDuplicateGroups: [],
      financePreview: {
        hasFinanceSheets: true,
        approvedInvoiceCount: 1,
        unapprovedInvoiceCount: 0,
        totalApprovedTuition: 1200000,
        confirmedPaymentCount: 1,
        totalConfirmedCollected: 200000,
        estimatedOutstanding: 1000000,
      },
    };

    const accountUpdates: unknown[] = [];
    const invoiceDeletes: unknown[] = [];
    let profileCalls = 0;

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'import_logs') {
          return {
            insert: jest.fn(() => ({
              select: jest.fn(() => ({
                single: jest.fn().mockResolvedValue({ data: { id: 'batch-inv-1' }, error: null }),
              })),
            })),
            update: jest.fn(() => makeQuery({ data: null, error: null })),
            select: jest.fn(() =>
              makeQuery({
                data: {
                  id: 'batch-inv-1',
                  status: 'completed',
                  import_type: 'tong_hop_catalog',
                  error_summary: JSON.stringify({
                    version: 1,
                    fileHash: 'inv-hash',
                    fileName: 'pilot.xlsx',
                    filters: { classCodes: ['12L1'], teacherNames: [] },
                    createdTeacherProfileIds: [],
                    createdTeacherAuthUserIds: [],
                    createdClassIds: [],
                    createdTimetableSlotIds: [],
                    createdStudentProfileIds: [],
                    createdStudentAuthUserIds: [],
                    createdParentProfileIds: [],
                    createdParentAuthUserIds: [],
                    createdParentLinkIds: [],
                    createdEnrollmentIds: [],
                    createdInvoiceIds: ['inv-new-1'],
                    reusedCounts: {
                      teachers: 1,
                      classes: 1,
                      timetableSlots: 0,
                      students: 1,
                      parents: 0,
                      parentLinks: 0,
                      enrollments: 0,
                      invoices: 0,
                    },
                  }),
                },
                error: null,
              })
            ),
          };
        }
        if (table === 'academic_years') {
          return makeQuery({
            data: [{ id: 'ay-1', name: '2026-2027', is_current: true }],
            error: null,
          });
        }
        if (table === 'subjects') {
          return makeQuery({ data: [{ id: 'sub-1', name: 'Vật lý', code: 'LY' }], error: null });
        }
        if (table === 'profiles') {
          profileCalls += 1;
          if (profileCalls % 3 === 1) {
            return makeQuery({
              data: [
                {
                  id: 'tch-1',
                  full_name: 'Cô Nguyệt',
                  email: 'nguyet@bhedu.vn',
                  role: 'teacher',
                  teacher_code: null,
                },
              ],
              error: null,
            });
          }
          if (profileCalls % 3 === 2) {
            return makeQuery({
              data: [
                {
                  id: 'stu-1',
                  full_name: 'Nguyễn An',
                  student_code: 'HS20260001',
                  student_id: null,
                  phone: null,
                  email: 'hs1@bhedu.vn',
                  personal_email: null,
                  grade_level: '12',
                  status: 'active',
                },
              ],
              error: null,
            });
          }
          return makeQuery({ data: [], error: null });
        }
        if (table === 'classes') {
          return makeQuery({
            data: [
              {
                id: 'cls-1',
                name: '12L1 — Cô Nguyệt',
                teacher_id: 'tch-1',
                academic_year_id: 'ay-1',
                subject_id: 'sub-1',
                schedule: null,
                status: 'active',
              },
            ],
            error: null,
          });
        }
        if (table === 'student_accounts') {
          return {
            select: jest.fn(() =>
              makeQuery({
                data: { id: 'acc-1', total_fees: 1200000, total_paid: 200000, balance: 1000000 },
                error: null,
              })
            ),
            update: jest.fn((payload: unknown) => {
              accountUpdates.push(payload);
              return makeQuery({ data: null, error: null });
            }),
          };
        }
        if (table === 'invoices') {
          return {
            select: jest.fn(() =>
              makeQuery({
                data: [
                  {
                    id: 'inv-new-1',
                    student_account_id: 'acc-1',
                    total_amount: 1200000,
                    paid_amount: 200000,
                  },
                ],
                error: null,
              })
            ),
            insert: jest.fn(() => ({
              select: jest.fn(() => ({
                single: jest.fn().mockResolvedValue({ data: { id: 'inv-new-1' }, error: null }),
              })),
            })),
            delete: jest.fn(() => ({
              in: jest.fn((_col: string, ids: unknown) => {
                invoiceDeletes.push(ids);
                return Promise.resolve({ error: null });
              }),
            })),
          };
        }
        return makeQuery({ data: [], error: null });
      }),
    };

    const result = await executeTongHopPilotImport(supabase as never, parsed, {
      actorId: 'admin-1',
      fileName: 'pilot.xlsx',
      fileSize: 1024,
      importInvoices: true,
    });

    expect(result.manifest.createdInvoiceIds).toEqual(['inv-new-1']);

    await rollbackTongHopBatch(supabase as never, 'batch-inv-1', 'admin-1');
    expect(invoiceDeletes).toEqual([['inv-new-1']]);
    expect(accountUpdates).toContainEqual({
      total_fees: 0,
      total_paid: 0,
      balance: 0,
    });
  });

  it('sets capacity and max_capacity dynamically for new and reused classes exceeding 12 students', async () => {
    const students = Array.from({ length: 14 }, (_, idx) => {
      const code = `HS2026${String(idx + 1).padStart(4, '0')}`;
      return {
        rowNumber: idx + 5,
        rawCode: `HS26${String(idx + 1).padStart(4, '0')}`,
        studentCode: code,
        legacyCode: `HS26${String(idx + 1).padStart(4, '0')}`,
        fullName: `Học Sinh ${idx + 1}`,
        phone: null,
        rawPhone: '',
        zaloName: null,
        nationalId: null,
        address: null,
        school: null,
        sheetWarning: null,
      };
    });

    const enrollments = students.map((s, idx) => ({
      rowNumber: idx + 5,
      rawStudentCode: s.rawCode,
      studentCode: s.studentCode,
      studentName: s.fullName,
      classCode: '12L1',
      teacherDisplayName: 'Cô Nguyệt',
      enrollmentDate: '2026-06-01',
      endDate: null,
      rawStatus: 'Đang học',
      mappedStatus: 'enrolled' as const,
      notes: null,
    }));

    const parsed: TongHopParsedWorkbook = {
      fileHash: 'cap-hash',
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
          teacherLookupKey: 'nguyet',
          currentName: '12',
          proposedName: '12L1',
          scheduleLabel: null,
          daysOfWeek: [],
          startTime: null,
          endTime: null,
          status: 'active',
          rawStatus: 'Đang hoạt động',
        },
      ],
      students,
      enrollments,
      invoices: [],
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

    const classUpdates: unknown[] = [];
    let profileCalls = 0;

    const supabase = {
      rpc: jest.fn().mockResolvedValue({ data: [{ id: 'enr-ok' }], error: null }),
      from: jest.fn((table: string) => {
        if (table === 'import_logs') {
          return {
            insert: jest.fn(() => ({
              select: jest.fn(() => ({
                single: jest.fn().mockResolvedValue({ data: { id: 'batch-cap-1' }, error: null }),
              })),
            })),
            update: jest.fn(() => makeQuery({ data: null, error: null })),
          };
        }
        if (table === 'academic_years') {
          return makeQuery({
            data: [{ id: 'ay-1', name: '2026-2027', is_current: true }],
            error: null,
          });
        }
        if (table === 'subjects') {
          return makeQuery({ data: [{ id: 'sub-1', name: 'Vật lý', code: 'LY' }], error: null });
        }
        if (table === 'profiles') {
          profileCalls += 1;
          if (profileCalls % 3 === 1) {
            return makeQuery({
              data: [
                {
                  id: 'tch-1',
                  full_name: 'Cô Nguyệt',
                  email: 'nguyet@bhedu.vn',
                  role: 'teacher',
                  teacher_code: null,
                },
              ],
              error: null,
            });
          }
          if (profileCalls % 3 === 2) {
            return makeQuery({
              data: students.map((s, idx) => ({
                id: `stu-${idx + 1}`,
                full_name: s.fullName,
                student_code: s.studentCode,
                student_id: null,
                phone: null,
                email: `${s.studentCode.toLowerCase()}@student.bhedu.vn`,
                personal_email: null,
                grade_level: '12',
                status: 'active',
              })),
              error: null,
            });
          }
          return makeQuery({ data: [], error: null });
        }
        if (table === 'classes') {
          return {
            ...makeQuery({
              data: [
                {
                  id: 'cls-1',
                  name: '12L1 — Cô Nguyệt',
                  teacher_id: 'tch-1',
                  academic_year_id: 'ay-1',
                  subject_id: 'sub-1',
                  schedule: null,
                  status: 'active',
                  capacity: 12,
                  max_capacity: 12,
                },
              ],
              error: null,
            }),
            update: jest.fn((payload: unknown) => {
              classUpdates.push(payload);
              return makeQuery({ data: null, error: null });
            }),
          };
        }
        return makeQuery({ data: [], error: null });
      }),
    };

    await executeTongHopPilotImport(supabase as never, parsed, {
      actorId: 'admin-1',
      fileName: 'cap.xlsx',
      fileSize: 512,
    });

    expect(classUpdates).toEqual([{ capacity: 25, max_capacity: 25 }]);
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
