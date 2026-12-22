import ExcelJS from 'exceljs';
import {
  buildSafeGoogleSheetExportUrl,
  normalizePhoneVN,
  normalizeStudentCode,
  normalizeSubjectName,
  normalizeTeacherLookupKey,
  normalizeTongHopDate,
  normalizeTongHopTime,
  parseScheduleDays,
  parseTongHopWorkbook,
} from '@/lib/imports/tongHopParser';

async function buildSampleWorkbookBuffer(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();

  const dml = wb.addWorksheet('DANH MỤC LỚP');
  dml.addRow(['DANH MỤC LỚP']);
  dml.addRow(['Note']);
  dml.addRow(['Note 2']);
  dml.addRow([
    'Mã lớp',
    'Khóa hệ thống',
    'Năm học',
    'Môn',
    'Khối',
    'Giáo viên',
    'Tên hiện tại',
    'Tên hiển thị đề xuất',
    'Lịch / nhận diện',
    'Tình trạng mapping',
    'Sheet nguồn',
    'Ghi chú',
    'File ID giáo viên',
    'Tự tạo tháng',
    'Ngày tạo trước',
    'Ghi chú chuyển đổi / lịch sử TEST',
    'Thứ học',
    'Giờ bắt đầu',
    'Giờ kết thúc',
    'Trạng thái lớp',
  ]);
  dml.addRow([
    '12L1',
    '2627-12L01',
    '2026-2027',
    'Vật lý',
    12,
    'Cô Nguyệt',
    '12 (3-5 17h)',
    '12L1 — T3-5 17:00-18:30 — Cô Nguyệt',
    'T3-5 17:00-18:30',
    'Đã chốt',
    '',
    '',
    '',
    'Có',
    null,
    '',
    'T3-5',
    new Date('1899-12-30T17:00:00.000Z'),
    new Date('1899-12-30T18:30:00.000Z'),
    'Đang hoạt động',
  ]);
  dml.addRow([
    '10H1',
    '2627-10H01',
    '2026-2027',
    'Hóa',
    10,
    'Cô Trúc',
    '10 Hóa',
    '10H1 — T7-CN 08:00-09:30 — Cô Trúc',
    'T7-CN 08:00-09:30',
    'Đã chốt',
    '',
    '',
    '',
    'Có',
    null,
    '',
    'T7-CN',
    '08:00',
    '09:30',
    'Đang hoạt động',
  ]);

  const hs = wb.addWorksheet('HỌC SINH');
  hs.addRow(['HỒ SƠ HỌC SINH']);
  hs.addRow(['Note']);
  hs.addRow([]);
  hs.addRow([
    'Mã HS',
    'Họ và tên',
    'SĐT PH',
    'Zalo PH',
    'Mã định danh',
    'Địa chỉ',
    'Cảnh báo',
    'Nguồn',
    'Trường',
  ]);
  hs.addRow([
    'HS260001',
    'Nguyễn Bảo Nam',
    '0987 743 138',
    'Phụ huynh Nam',
    '0792090001',
    'Thủ Đức',
    '',
    '',
    'THPT A',
  ]);
  hs.addRow([
    'HS260002',
    'Nguyễn Minh Khang',
    918975975,
    'Phụ huynh Nam',
    '',
    'Quận 9',
    '',
    '',
    'THPT A',
  ]);
  hs.addRow(['HS260003', 'Nguyễn Minh Khang', '04935175734', '', '', '', '', '', '']);

  const dk = wb.addWorksheet('ĐĂNG KÝ HỌC');
  dk.addRow(['ĐĂNG KÝ HỌC']);
  dk.addRow(['Note']);
  dk.addRow(['Note']);
  dk.addRow([
    'Mã HS',
    'Họ và tên',
    'Mã lớp',
    'Giáo viên',
    'Nhập học',
    'Kết thúc',
    'Trạng thái',
    'Ghi chú',
  ]);
  dk.addRow([
    'HS260001',
    'Nguyễn Bảo Nam',
    '12L1',
    'Cô Nguyệt',
    '01/06/2026',
    null,
    'Đang học',
    '',
  ]);
  dk.addRow([
    'HS260002',
    'Nguyễn Minh Khang',
    '12L1',
    'Cô Nguyệt',
    new Date('2026-06-02T00:00:00.000Z'),
    '15/06/2026',
    'Đã nghỉ',
    'Nghỉ hè',
  ]);
  dk.addRow([
    'HS260003',
    'Nguyễn Minh Khang',
    '10H1',
    'Cô Trúc',
    '2026-06-03',
    null,
    'Đang học',
    '',
  ]);

  const lp = wb.addWorksheet('PROD LẬP HỌC PHÍ');
  lp.addRow(['LẬP HỌC PHÍ']);
  lp.addRow([]);
  lp.addRow([]);
  lp.addRow([
    'Tháng',
    'Mã HS',
    'Họ và tên',
    'Lớp',
    'Giáo viên',
    'Phải thu đã duyệt',
    'Gợi ý',
    'Ghi chú',
    'Duyệt học phí',
    'Mã khoản',
  ]);
  lp.addRow([
    '10/2026',
    'HS260001',
    'Nguyễn Bảo Nam',
    '12L1',
    'Cô Nguyệt',
    1000000,
    1000000,
    '',
    'Chốt',
    'HP-202610-HS260001-12L1',
  ]);
  lp.addRow([
    '10/2026',
    'HS260003',
    'Nguyễn Minh Khang',
    '10H1',
    'Cô Trúc',
    800000,
    800000,
    '',
    'Chốt',
    'HP-202610-HS260003-10H1',
  ]);

  const tt = wb.addWorksheet('PROD THU TIỀN');
  tt.addRow(['THU TIỀN']);
  tt.addRow([]);
  tt.addRow([]);
  tt.addRow([
    'Mã giao dịch',
    'Ngày thu',
    'Học sinh',
    'Mã khoản',
    'Mã HS',
    'Họ và tên',
    'Số tiền nhận',
    'Phương thức',
    'Mã KT',
    'Người thu',
    'Ghi chú',
    'Trạng thái',
  ]);
  tt.addRow([
    'PT-1',
    '2026-10-05',
    'Nam | 12L1',
    'HP-202610-HS260001-12L1',
    'HS260001',
    'Nguyễn Bảo Nam',
    600000,
    'Chuyển khoản',
    '',
    '',
    '',
    'Đã chốt',
  ]);

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

describe('tongHopParser', () => {
  it('normalizes Vietnamese phone numbers, codes, dates, times, and weekdays', () => {
    expect(normalizePhoneVN('0987 743 138')).toMatchObject({
      normalized: '0987743138',
      status: 'valid',
    });
    expect(normalizePhoneVN(918975975)).toMatchObject({
      normalized: '0918975975',
      status: 'valid',
    });
    expect(normalizePhoneVN('+84 908 600 189')).toMatchObject({
      normalized: '0908600189',
      status: 'valid',
    });
    expect(normalizePhoneVN('04935175734').status).toBe('invalid');

    expect(normalizeStudentCode('hs260001')).toMatchObject({
      normalized: 'HS20260001',
      legacyShort: 'HS260001',
      valid: true,
    });

    expect(normalizeTongHopDate('02/06/2026')).toMatchObject({ iso: '2026-06-02', valid: true });
    expect(normalizeTongHopDate(new Date('2026-06-01T00:00:00.000Z'))).toMatchObject({
      iso: '2026-06-01',
      valid: true,
    });

    expect(normalizeTongHopTime(new Date('1899-12-30T17:00:00.000Z'))).toBe('17:00');
    expect(normalizeTongHopTime('18h30')).toBe('18:30');
    expect(parseScheduleDays('T3-5')).toEqual([1, 3]);
    expect(parseScheduleDays('T7-CN')).toEqual([5, 6]);
    expect(normalizeSubjectName('Hóa')).toBe('Hóa học');
    expect(normalizeTeacherLookupKey('20. Thầy_Khang (Toán)')).toBe('khang');
  });

  it('validates Google Sheet URLs against SSRF hosts', () => {
    expect(
      buildSafeGoogleSheetExportUrl(
        'https://docs.google.com/spreadsheets/d/1TEAUm7A5avS70SC_V_7spyZu_GtwM5w1adpXuu40qNs/edit'
      )
    ).toBe(
      'https://docs.google.com/spreadsheets/d/1TEAUm7A5avS70SC_V_7spyZu_GtwM5w1adpXuu40qNs/export?format=xlsx'
    );
    expect(() => buildSafeGoogleSheetExportUrl('http://127.0.0.1:8080/secret')).toThrow();
    expect(() =>
      buildSafeGoogleSheetExportUrl('https://evil.example.com/spreadsheets/d/abc')
    ).toThrow();
  });

  it('parses and filters pilot classCodes cleanly with read-only finance preview and warnings', async () => {
    const buffer = await buildSampleWorkbookBuffer();
    const parsed = await parseTongHopWorkbook(buffer, { classCodes: ['12L1'] });

    expect(parsed.availableClasses).toHaveLength(2);
    expect(parsed.classes).toHaveLength(1);
    expect(parsed.classes[0]!.classCode).toBe('12L1');
    expect(parsed.classes[0]!.daysOfWeek).toEqual([1, 3]);
    expect(parsed.classes[0]!.startTime).toBe('17:00');

    expect(parsed.students).toHaveLength(2);
    expect(parsed.students.map((s) => s.studentCode)).toEqual(['HS20260001', 'HS20260002']);
    expect(parsed.students[1]!.phone).toBe('0918975975');

    expect(parsed.enrollments).toHaveLength(2);
    expect(parsed.enrollments[1]!.mappedStatus).toBe('withdrawn');
    expect(parsed.enrollments[1]!.endDate).toBe('2026-06-15');

    // Read-only finance preview & per-item invoice mapping scoped to 12L1 only
    expect(parsed.financePreview).toMatchObject({
      hasFinanceSheets: true,
      approvedInvoiceCount: 1,
      totalApprovedTuition: 1000000,
      confirmedPaymentCount: 1,
      totalConfirmedCollected: 600000,
      estimatedOutstanding: 400000,
    });
    expect(parsed.invoices).toEqual([
      expect.objectContaining({
        itemCode: 'HP-202610-HS260001-12L1',
        billingMonth: '2026-10',
        billingPeriod: '2026-10-01',
        studentCode: 'HS20260001',
        classCode: '12L1',
        totalAmount: 1000000,
        paidAmount: 600000,
        remainingDebt: 400000,
        status: 'partial',
      }),
    ]);
  });

  it('flags invalid phone numbers and duplicate names when scanning unfiltered workbook', async () => {
    const buffer = await buildSampleWorkbookBuffer();
    const parsed = await parseTongHopWorkbook(buffer);

    expect(parsed.issues.some((i) => i.code === 'INVALID_PHONE' && i.row === 7)).toBe(true);
    expect(parsed.inFileDuplicateGroups).toHaveLength(1);
    expect(parsed.inFileDuplicateGroups[0]!.fullName).toBe('Nguyễn Minh Khang');
  });

  it('skips inactive classes by default unless includeInactiveClasses is enabled', async () => {
    const wb = new ExcelJS.Workbook();
    const dml = wb.addWorksheet('DANH MỤC LỚP');
    dml.addRow([
      'Mã lớp',
      'Năm học',
      'Môn',
      'Khối',
      'Giáo viên',
      'Thứ học',
      'Giờ bắt đầu',
      'Giờ kết thúc',
      'Trạng thái lớp',
    ]);
    dml.addRow([
      '12L1',
      '2026-2027',
      'Vật lý',
      12,
      'Cô Nguyệt',
      'T3-5',
      '17:00',
      '18:30',
      'Đang hoạt động',
    ]);
    dml.addRow([
      '9T7',
      '2026-2027',
      'Toán',
      9,
      'Thầy Khang',
      'CN',
      '18:30',
      '20:00',
      'Ngừng sử dụng',
    ]);

    const dk = wb.addWorksheet('ĐĂNG KÝ HỌC');
    dk.addRow(['Mã HS', 'Họ và tên', 'Mã lớp', 'Giáo viên', 'Nhập học', 'Kết thúc', 'Trạng thái']);
    dk.addRow(['HS260001', 'Học sinh A', '12L1', 'Cô Nguyệt', '2026-06-02', '', 'Đang học']);
    dk.addRow(['HS260002', 'Học sinh B', '9T7', 'Thầy Khang', '2026-06-02', '', 'Đang học']);

    const hs = wb.addWorksheet('HỌC SINH');
    hs.addRow(['Mã HS', 'Họ và tên', 'SĐT PH']);
    hs.addRow(['HS260001', 'Học sinh A', '0912345678']);
    hs.addRow(['HS260002', 'Học sinh B', '0912345679']);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsedDefault = await parseTongHopWorkbook(buf);
    expect(parsedDefault.classes.map((c) => c.classCode)).toEqual(['12L1']);
    expect(parsedDefault.students.map((s) => s.studentCode)).toEqual(['HS20260001']);

    const parsedAll = await parseTongHopWorkbook(buf, { includeInactiveClasses: true });
    expect(parsedAll.classes.map((c) => c.classCode)).toEqual(['12L1', '9T7']);
    expect(parsedAll.students.map((s) => s.studentCode)).toEqual(['HS20260001', 'HS20260002']);
  });

  it('resolves blank enrollment dates from class sheets, billing period, or academic year while rejecting malformed dates', async () => {
    const wb = new ExcelJS.Workbook();
    const dml = wb.addWorksheet('DANH MỤC LỚP');
    dml.addRow([
      'Mã lớp',
      'Năm học',
      'Môn',
      'Khối',
      'Giáo viên',
      'Sheet nguồn',
      'Thứ học',
      'Giờ bắt đầu',
      'Giờ kết thúc',
      'Trạng thái lớp',
    ]);
    dml.addRow([
      '9T4',
      '2026-2027',
      'Toán',
      9,
      'Thầy Phúc',
      '12. Thầy_Phúc (Toán)',
      'T2-4',
      '17:00',
      '18:30',
      'Đang hoạt động',
    ]);

    const teacherSheet = wb.addWorksheet('12. Thầy_Phúc (Toán)');
    teacherSheet.addRow(['STT', 'Họ và tên', 'Nhập học']);
    teacherSheet.addRow([1, 'Trịnh Ng An Thuyên', new Date('2026-06-06T00:00:00.000Z')]);

    const billing = wb.addWorksheet('PROD LẬP HỌC PHÍ');
    billing.addRow([
      'Mã khoản',
      'Tháng',
      'Mã HS',
      'Họ và tên',
      'Lớp',
      'Giáo viên',
      'Phải thu đã duyệt',
      'Duyệt học phí',
    ]);
    billing.addRow([
      'HP-202609-HS260002-9T4',
      '09/2026',
      'HS260002',
      'Học sinh B',
      '9T4',
      'Thầy Phúc',
      1000000,
      'Chốt',
    ]);

    const dk = wb.addWorksheet('ĐĂNG KÝ HỌC');
    dk.addRow(['Mã HS', 'Họ và tên', 'Mã lớp', 'Giáo viên', 'Nhập học', 'Kết thúc', 'Trạng thái']);
    dk.addRow(['HS260001', 'Trịnh Ng An Thuyên', '9T4', 'Thầy Phúc', '', '', 'Đang học']);
    dk.addRow(['HS260002', 'Học sinh B', '9T4', 'Thầy Phúc', '', '', 'Đang học']);
    dk.addRow(['HS260003', 'Học sinh C', '9T4', 'Thầy Phúc', '', '2026-08-23', 'Đổi lớp']);
    dk.addRow(['HS260004', 'Học sinh D', '9T4', 'Thầy Phúc', '', '', 'Đang học']);
    dk.addRow(['HS260005', 'Học sinh E', '9T4', 'Thầy Phúc', 'khong-hop-le', '', 'Đang học']);

    const hs = wb.addWorksheet('HỌC SINH');
    hs.addRow(['Mã HS', 'Họ và tên', 'SĐT PH']);
    hs.addRow(['HS260001', 'Trịnh Ng An Thuyên', '0912345671']);
    hs.addRow(['HS260002', 'Học sinh B', '0912345672']);
    hs.addRow(['HS260003', 'Học sinh C', '0912345673']);
    hs.addRow(['HS260004', 'Học sinh D', '0912345674']);
    hs.addRow(['HS260005', 'Học sinh E', '0912345675']);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseTongHopWorkbook(buf);

    const byCode = Object.fromEntries(
      parsed.enrollments.map((e) => [e.studentCode, e.enrollmentDate])
    );
    expect(byCode).toEqual({
      HS20260001: '2026-06-06', // from class sheet
      HS20260002: '2026-09-01', // from earliest billing period
      HS20260003: '2026-08-01', // from end date month
      HS20260004: '2026-06-01', // from academic year default
    });
    expect(parsed.issues.filter((i) => i.code === 'FALLBACK_ENROLLMENT_DATE')).toHaveLength(4);
    expect(parsed.issues.filter((i) => i.code === 'INVALID_ENROLLMENT_DATE')).toHaveLength(1);
    expect(parsed.issues.find((i) => i.code === 'INVALID_ENROLLMENT_DATE')?.value).toBe(
      'khong-hop-le'
    );
  });

  it('applies post-adjustment amounts and cancellations from PROD KẾ TOÁN VẬN HÀNH', async () => {
    const wb = new ExcelJS.Workbook();
    const dm = wb.addWorksheet('DANH MỤC LỚP');
    dm.addRow(['Mã lớp', 'Năm học', 'Môn', 'Giáo viên', 'Tình trạng mapping']);
    dm.addRow(['9T1', '2026-2027', 'Toán', 'Cô Dung', 'Đã chốt']);

    const hs = wb.addWorksheet('HỌC SINH');
    hs.addRow(['Mã HS', 'Họ và tên', 'SĐT PH']);
    hs.addRow(['HS260001', 'Học sinh Thường', '0912345671']);
    hs.addRow(['HS260002', 'Học sinh Hủy', '0912345672']);
    hs.addRow(['HS260003', 'Học sinh Giảm', '0912345673']);

    const dk = wb.addWorksheet('ĐĂNG KÝ HỌC');
    dk.addRow(['Mã HS', 'Họ và tên', 'Mã lớp', 'Giáo viên', 'Nhập học', 'Kết thúc', 'Trạng thái']);
    dk.addRow(['HS260001', 'Học sinh Thường', '9T1', 'Cô Dung', '2026-06-01', '', 'Đang học']);
    dk.addRow(['HS260002', 'Học sinh Hủy', '9T1', 'Cô Dung', '2026-06-01', '', 'Đã nghỉ']);
    dk.addRow(['HS260003', 'Học sinh Giảm', '9T1', 'Cô Dung', '2026-06-01', '', 'Đang học']);

    const lp = wb.addWorksheet('PROD LẬP HỌC PHÍ');
    lp.addRow([
      'Tháng',
      'Mã HS',
      'Họ và tên',
      'Lớp',
      'Giáo viên',
      'Phải thu đã duyệt',
      'Ghi chú',
      'Duyệt học phí',
      'Mã khoản',
    ]);
    lp.addRow([
      '11/2026',
      'HS260001',
      'Học sinh Thường',
      '9T1',
      'Cô Dung',
      1_000_000,
      '',
      'Chốt',
      'HP-202611-HS260001-9T1',
    ]);
    lp.addRow([
      '11/2026',
      'HS260002',
      'Học sinh Hủy',
      '9T1',
      'Cô Dung',
      1_000_000,
      '',
      'Chốt',
      'HP-202611-HS260002-9T1',
    ]);
    lp.addRow([
      '11/2026',
      'HS260003',
      'Học sinh Giảm',
      '9T1',
      'Cô Dung',
      1_000_000,
      '',
      'Chốt',
      'HP-202611-HS260003-9T1',
    ]);

    const tt = wb.addWorksheet('PROD THU TIỀN');
    tt.addRow(['Mã giao dịch', 'Mã khoản', 'Số tiền nhận', 'Trạng thái']);
    tt.addRow(['PT-1', 'HP-202611-HS260003-9T1', 500_000, 'Đã chốt']);

    const kt = wb.addWorksheet('PROD KẾ TOÁN VẬN HÀNH');
    kt.addRow([
      'Mã khoản',
      'Tháng',
      'Mã HS',
      'Họ và tên',
      'Mã lớp',
      'Phải thu',
      'Cảnh báo / ghi chú',
    ]);
    kt.addRow([
      'HP-202611-HS260001-9T1',
      '11/2026',
      'HS260001',
      'Học sinh Thường',
      '9T1',
      1_000_000,
      '',
    ]);
    kt.addRow([
      'HP-202611-HS260002-9T1',
      '11/2026',
      'HS260002',
      'Học sinh Hủy',
      '9T1',
      0,
      '[KT17] Hủy khoản; Đã nghỉ',
    ]);
    kt.addRow([
      'HP-202611-HS260003-9T1',
      '11/2026',
      'HS260003',
      'Học sinh Giảm',
      '9T1',
      500_000,
      '[KT17] Điều chỉnh; Giảm hp',
    ]);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await parseTongHopWorkbook(buf);

    expect(parsed.invoices).toHaveLength(2);
    expect(parsed.invoices.find((i) => i.itemCode === 'HP-202611-HS260002-9T1')).toBeUndefined();
    expect(parsed.invoices.find((i) => i.itemCode === 'HP-202611-HS260003-9T1')).toMatchObject({
      totalAmount: 500_000,
      paidAmount: 500_000,
      remainingDebt: 0,
      status: 'paid',
      note: '[KT17] Điều chỉnh; Giảm hp',
    });
    expect(parsed.financePreview.approvedInvoiceCount).toBe(2);
    expect(parsed.financePreview.totalApprovedTuition).toBe(1_500_000);
    expect(parsed.financePreview.estimatedOutstanding).toBe(1_000_000);
  });
});
