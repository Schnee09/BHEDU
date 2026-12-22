import crypto from 'node:crypto';
import ExcelJS, { type CellValue, type Worksheet } from 'exceljs';
import { isValidDateOnly } from '@/lib/enrollments/effectiveDates';

export const TONG_HOP_SOURCE_SYSTEM = 'tong_hop_hp';
export const MAX_TONG_HOP_FILE_BYTES = 25 * 1024 * 1024;

export interface TongHopIssue {
  sheet: string;
  row: number;
  field: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  value?: string;
}

export interface ParsedStudentRecord {
  rowNumber: number;
  rawCode: string;
  studentCode: string;
  legacyCode: string | null;
  fullName: string;
  phone: string | null;
  rawPhone: string;
  zaloName: string | null;
  nationalId: string | null;
  address: string | null;
  school: string | null;
  sheetWarning: string | null;
}

export interface ParsedClassRecord {
  rowNumber: number;
  classCode: string;
  systemKey: string | null;
  academicYear: string;
  subjectName: string;
  gradeLevel: string | null;
  teacherDisplayName: string;
  teacherLookupKey: string;
  currentName: string | null;
  proposedName: string | null;
  scheduleLabel: string | null;
  daysOfWeek: number[];
  startTime: string | null;
  endTime: string | null;
  status: 'active' | 'inactive';
  rawStatus: string;
  sourceSheetName?: string | null;
}

export type MappedEnrollmentStatus = 'enrolled' | 'withdrawn' | 'dropped' | 'transferred';

export interface ParsedEnrollmentRecord {
  rowNumber: number;
  rawStudentCode: string;
  studentCode: string;
  studentName: string;
  classCode: string;
  teacherDisplayName: string;
  enrollmentDate: string;
  endDate: string | null;
  rawStatus: string;
  mappedStatus: MappedEnrollmentStatus;
  notes: string | null;
}

export interface ParsedFinancePreviewSummary {
  hasFinanceSheets: boolean;
  approvedInvoiceCount: number;
  unapprovedInvoiceCount: number;
  totalApprovedTuition: number;
  confirmedPaymentCount: number;
  totalConfirmedCollected: number;
  estimatedOutstanding: number;
}

export interface ParsedInvoiceRecord {
  rowNumber: number;
  itemCode: string;
  billingMonth: string;
  billingPeriod: string;
  studentCode: string;
  rawStudentCode: string;
  studentName: string;
  classCode: string;
  teacherName: string;
  totalAmount: number;
  paidAmount: number;
  remainingDebt: number;
  status: 'paid' | 'partial' | 'pending';
  note: string | null;
}

export interface TongHopPilotFilterOptions {
  classCodes?: string[];
  teacherNames?: string[];
  includeInactiveClasses?: boolean;
}

export interface TongHopParsedWorkbook {
  fileHash: string;
  availableClasses: Array<{
    classCode: string;
    className: string;
    teacherName: string;
    subjectName: string;
    status: 'active' | 'inactive';
  }>;
  availableTeachers: string[];
  appliedFilters: {
    classCodes: string[];
    teacherNames: string[];
    includeInactiveClasses?: boolean;
  };
  students: ParsedStudentRecord[];
  classes: ParsedClassRecord[];
  enrollments: ParsedEnrollmentRecord[];
  invoices: ParsedInvoiceRecord[];
  issues: TongHopIssue[];
  inFileDuplicateGroups: Array<{
    key: string;
    reason: 'student_code' | 'phone_and_name' | 'full_name';
    rows: number[];
    studentCodes: string[];
    fullName: string;
  }>;
  financePreview: ParsedFinancePreviewSummary;
}

const EXCEL_EPOCH_OFFSET_DAYS = 25_569;
const MILLISECONDS_PER_DAY = 86_400_000;

function unwrapCell(value: CellValue): unknown {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return value.result ?? '';
    if ('text' in value) return value.text ?? '';
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('error' in value) return '';
    return String(value);
  }
  return value;
}

function asTrimmedString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && !(value instanceof Date)) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function normalizeVietnameseText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize Vietnamese phone numbers (10 digits starting with 0, e.g. 09xx/03xx/07xx/08xx/05xx).
 */
export function normalizePhoneVN(raw: unknown): {
  normalized: string | null;
  status: 'valid' | 'empty' | 'invalid';
  raw: string;
  note?: string;
} {
  const rawStr = asTrimmedString(raw);
  if (!rawStr) {
    return { normalized: null, status: 'empty', raw: '' };
  }

  let digits = rawStr.replace(/\D/g, '');
  if (digits.startsWith('84') && (digits.length === 11 || digits.length === 12)) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.length === 9 && /^[35789]/.test(digits)) {
    // Excel strips leading zero when cells are stored numerically
    digits = `0${digits}`;
  }

  if (/^0[35789]\d{8}$/.test(digits)) {
    return { normalized: digits, status: 'valid', raw: rawStr };
  }

  return {
    normalized: null,
    status: 'invalid',
    raw: rawStr,
    note: `Số điện thoại không hợp lệ theo chuẩn di động Việt Nam (${rawStr})`,
  };
}

/**
 * Normalize Tong_Hop student code: e.g. HS260001 -> HS20260001 while preserving legacy short code.
 */
export function normalizeStudentCode(raw: unknown): {
  normalized: string | null;
  legacyShort: string | null;
  valid: boolean;
  raw: string;
} {
  const rawStr = asTrimmedString(raw).toUpperCase().replace(/\s+/g, '');
  if (!rawStr) {
    return { normalized: null, legacyShort: null, valid: false, raw: '' };
  }

  const shortMatch = rawStr.match(/^HS(\d{2})(\d{4,5})$/);
  if (shortMatch) {
    const yearSuffix = shortMatch[1];
    const seq = shortMatch[2];
    return {
      normalized: `HS20${yearSuffix}${seq}`,
      legacyShort: rawStr,
      valid: true,
      raw: rawStr,
    };
  }

  if (/^HS\d{4}\d{4,5}$/.test(rawStr) || /^STU-\d{4}-\d{4}$/.test(rawStr)) {
    return { normalized: rawStr, legacyShort: null, valid: true, raw: rawStr };
  }

  return { normalized: null, legacyShort: null, valid: false, raw: rawStr };
}

/**
 * Normalize Date, Excel serial number, DD/MM/YYYY, or YYYY-MM-DD to YYYY-MM-DD in UTC-safe fashion.
 */
export function normalizeTongHopDate(raw: unknown): {
  iso: string | null;
  valid: boolean;
  raw: string;
} {
  if (raw === null || raw === undefined || raw === '') {
    return { iso: null, valid: true, raw: '' };
  }

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return { iso: null, valid: false, raw: 'Invalid Date' };
    return { iso: raw.toISOString().slice(0, 10), valid: true, raw: raw.toISOString() };
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1000) {
    const timestamp = Math.round((raw - EXCEL_EPOCH_OFFSET_DAYS) * MILLISECONDS_PER_DAY);
    const iso = new Date(timestamp).toISOString().slice(0, 10);
    return { iso, valid: isValidDateOnly(iso), raw: String(raw) };
  }

  const rawStr = asTrimmedString(raw);
  if (!rawStr) return { iso: null, valid: true, raw: '' };

  if (isValidDateOnly(rawStr)) {
    return { iso: rawStr, valid: true, raw: rawStr };
  }

  const isoPrefix = rawStr.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (isoPrefix?.[1] && isValidDateOnly(isoPrefix[1])) {
    return { iso: isoPrefix[1], valid: true, raw: rawStr };
  }

  const dmy = rawStr.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1]!.padStart(2, '0');
    const month = dmy[2]!.padStart(2, '0');
    const year = dmy[3]!.length === 2 ? `20${dmy[3]}` : dmy[3]!;
    const iso = `${year}-${month}-${day}`;
    return { iso: isValidDateOnly(iso) ? iso : null, valid: isValidDateOnly(iso), raw: rawStr };
  }

  return { iso: null, valid: false, raw: rawStr };
}

/**
 * Normalize Excel time-only Date (UTC hours/minutes) or "17:00" / "17h30" strings to HH:MM.
 */
export function normalizeTongHopTime(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const h = String(raw.getUTCHours()).padStart(2, '0');
    const m = String(raw.getUTCMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw < 1) {
    const totalMinutes = Math.round(raw * 24 * 60);
    const h = String(Math.floor(totalMinutes / 60) % 24).padStart(2, '0');
    const m = String(totalMinutes % 60).padStart(2, '0');
    return `${h}:${m}`;
  }

  const rawStr = asTrimmedString(raw);
  const timeMatch = rawStr.match(/^(\d{1,2})[:hH](\d{2})?(?::\d{2})?$/);
  if (timeMatch) {
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] ?? '0');
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Parse Vietnamese weekday expressions like "T3-5", "T2-4-6", "T7-CN", "CN" into 0..6 (Mon=0..Sun=6).
 */
export function parseScheduleDays(raw: unknown): number[] {
  const rawStr = asTrimmedString(raw).toUpperCase();
  if (!rawStr) return [];

  const days = new Set<number>();
  if (rawStr.includes('CN')) {
    days.add(6);
  }

  // Match T2-4-6 chains as well as standalone numbers 2..7
  const digits = rawStr.replace(/CN/g, '').match(/[2-7]/g) || [];
  for (const d of digits) {
    days.add(Number(d) - 2);
  }

  return Array.from(days).sort((a, b) => a - b);
}

/**
 * Map subject aliases in Tong_Hop to canonical subject names in BH-EDU.
 */
export function normalizeSubjectName(raw: unknown): string {
  const rawStr = asTrimmedString(raw);
  if (!rawStr) return '';

  const key = normalizeVietnameseText(rawStr);
  const aliasMap: Record<string, string> = {
    toan: 'Toán',
    'toan hoc': 'Toán',
    van: 'Ngữ văn',
    'ngu van': 'Ngữ văn',
    anh: 'Tiếng Anh',
    'tieng anh': 'Tiếng Anh',
    ly: 'Vật lý',
    'vat ly': 'Vật lý',
    'vat li': 'Vật lý',
    hoa: 'Hóa học',
    'hoa hoc': 'Hóa học',
    sinh: 'Sinh học',
    'sinh hoc': 'Sinh học',
  };

  return aliasMap[key] || rawStr;
}

/**
 * Extract canonical lowercase lookup token from Tong_Hop teacher names like "Cô Nguyệt" or "20. Thầy_Khang (Toán)".
 */
export function normalizeTeacherLookupKey(raw: unknown): string {
  const rawStr = asTrimmedString(raw);
  if (!rawStr) return '';

  const cleaned = normalizeVietnameseText(rawStr)
    .replace(/^\d+\.\s*/, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/^(co|thay|gv|giao vien)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

export function mapEnrollmentStatus(raw: unknown): {
  status: MappedEnrollmentStatus;
  raw: string;
  valid: boolean;
} {
  const rawStr = asTrimmedString(raw);
  const key = normalizeVietnameseText(rawStr);

  if (!key || key === 'dang hoc')
    return { status: 'enrolled', raw: rawStr || 'Đang học', valid: true };
  if (key === 'da nghi' || key === 'nghi hoc')
    return { status: 'withdrawn', raw: rawStr, valid: true };
  if (key === 'tam nghi') return { status: 'dropped', raw: rawStr, valid: true };
  if (key === 'doi lop' || key === 'chuyen lop')
    return { status: 'transferred', raw: rawStr, valid: true };

  return { status: 'enrolled', raw: rawStr, valid: false };
}

/**
 * Validate and convert a Google Sheet URL into a direct xlsx export URL (only docs.google.com/spreadsheets).
 */
export function buildSafeGoogleSheetExportUrl(inputUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(inputUrl.trim());
  } catch {
    throw new Error('URL Google Sheet không hợp lệ');
  }

  if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
    throw new Error('Chỉ hỗ trợ URL https://docs.google.com/spreadsheets/...');
  }

  const match = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!match?.[1]) {
    throw new Error('Không tìm thấy ID bảng tính trong URL Google Sheet');
  }

  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=xlsx`;
}

function findHeaderRow(
  worksheet: Worksheet,
  requiredCols: string[]
): { rowNumber: number; colMap: Map<string, number> } | null {
  const maxScan = Math.min(10, worksheet.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = worksheet.getRow(r);
    const colMap = new Map<string, number>();
    for (let c = 1; c <= row.cellCount; c++) {
      const text = asTrimmedString(unwrapCell(row.getCell(c).value));
      if (text) {
        colMap.set(normalizeVietnameseText(text), c);
      }
    }
    const hasAll = requiredCols.every((req) => colMap.has(normalizeVietnameseText(req)));
    if (hasAll) {
      return { rowNumber: r, colMap };
    }
  }
  return null;
}

function cellByCol(
  worksheet: Worksheet,
  rowNum: number,
  colMap: Map<string, number>,
  colName: string
): unknown {
  const colIdx = colMap.get(normalizeVietnameseText(colName));
  if (!colIdx) return '';
  return unwrapCell(worksheet.getRow(rowNum).getCell(colIdx).value);
}

/**
 * Parse and normalize a Tong_Hop_HP .xlsx workbook buffer into staging preview entities.
 */
export async function parseTongHopWorkbook(
  buffer: Buffer | ArrayBuffer,
  filters: TongHopPilotFilterOptions = {}
): Promise<TongHopParsedWorkbook> {
  const nodeBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const fileHash = crypto.createHash('sha256').update(nodeBuffer).digest('hex');

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(nodeBuffer as unknown as ArrayBuffer);

  const issues: TongHopIssue[] = [];

  // 1. Parse DANH MỤC LỚP
  const classSheet = workbook.getWorksheet('DANH MỤC LỚP');
  if (!classSheet) {
    throw new Error("Thiếu sheet 'DANH MỤC LỚP' trong file Tong_Hop");
  }
  const classHeader = findHeaderRow(classSheet, ['Mã lớp', 'Năm học', 'Môn', 'Giáo viên']);
  if (!classHeader) {
    throw new Error("Không tìm thấy dòng tiêu đề hợp lệ trong sheet 'DANH MỤC LỚP'");
  }

  const allClasses: ParsedClassRecord[] = [];
  const seenClassCodes = new Set<string>();

  for (let r = classHeader.rowNumber + 1; r <= classSheet.rowCount; r++) {
    const classCode = asTrimmedString(
      cellByCol(classSheet, r, classHeader.colMap, 'Mã lớp')
    ).toUpperCase();
    const rawTeacher = asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Giáo viên'));
    if (!classCode && !rawTeacher) continue;

    if (!classCode) {
      issues.push({
        sheet: 'DANH MỤC LỚP',
        row: r,
        field: 'Mã lớp',
        severity: 'error',
        code: 'MISSING_CLASS_CODE',
        message: 'Thiếu mã lớp',
      });
      continue;
    }

    if (seenClassCodes.has(classCode)) {
      issues.push({
        sheet: 'DANH MỤC LỚP',
        row: r,
        field: 'Mã lớp',
        severity: 'error',
        code: 'DUPLICATE_CLASS_CODE',
        message: `Trùng mã lớp ${classCode} trong DANH MỤC LỚP`,
        value: classCode,
      });
      continue;
    }
    seenClassCodes.add(classCode);

    const rawSubject = asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Môn'));
    const subjectName = normalizeSubjectName(rawSubject);
    if (!subjectName) {
      issues.push({
        sheet: 'DANH MỤC LỚP',
        row: r,
        field: 'Môn',
        severity: 'warning',
        code: 'MISSING_SUBJECT',
        message: `Lớp ${classCode} chưa có môn học`,
      });
    }

    if (!rawTeacher) {
      issues.push({
        sheet: 'DANH MỤC LỚP',
        row: r,
        field: 'Giáo viên',
        severity: 'error',
        code: 'MISSING_TEACHER',
        message: `Lớp ${classCode} thiếu tên giáo viên`,
      });
      continue;
    }

    const rawStatus = asTrimmedString(
      cellByCol(classSheet, r, classHeader.colMap, 'Trạng thái lớp')
    );
    const status: 'active' | 'inactive' =
      normalizeVietnameseText(rawStatus) === 'ngung su dung' ? 'inactive' : 'active';

    const rawDays = cellByCol(classSheet, r, classHeader.colMap, 'Thứ học');
    const daysOfWeek = parseScheduleDays(rawDays);
    const startTime = normalizeTongHopTime(
      cellByCol(classSheet, r, classHeader.colMap, 'Giờ bắt đầu')
    );
    const endTime = normalizeTongHopTime(
      cellByCol(classSheet, r, classHeader.colMap, 'Giờ kết thúc')
    );

    if (status === 'active' && (daysOfWeek.length === 0 || !startTime || !endTime)) {
      issues.push({
        sheet: 'DANH MỤC LỚP',
        row: r,
        field: 'Lịch học',
        severity: 'warning',
        code: 'INCOMPLETE_TIMETABLE',
        message: `Lớp ${classCode} chưa đủ thứ/giờ học, sẽ tạo lớp nhưng bỏ qua slot thời khóa biểu`,
      });
    }

    allClasses.push({
      rowNumber: r,
      classCode,
      systemKey:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Khóa hệ thống')) || null,
      academicYear:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Năm học')) || '2026-2027',
      subjectName,
      gradeLevel: asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Khối')) || null,
      teacherDisplayName: rawTeacher,
      teacherLookupKey: normalizeTeacherLookupKey(rawTeacher),
      currentName:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Tên hiện tại')) || null,
      proposedName:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Tên hiển thị đề xuất')) ||
        null,
      scheduleLabel:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Lịch / nhận diện')) || null,
      daysOfWeek,
      startTime,
      endTime,
      status,
      rawStatus: rawStatus || 'Đang hoạt động',
      sourceSheetName:
        asTrimmedString(cellByCol(classSheet, r, classHeader.colMap, 'Sheet nguồn')) || null,
    });
  }

  const availableTeachers = Array.from(new Set(allClasses.map((c) => c.teacherDisplayName))).sort(
    (a, b) => a.localeCompare(b, 'vi')
  );
  const availableClasses = allClasses.map((c) => ({
    classCode: c.classCode,
    className: c.proposedName || c.currentName || c.classCode,
    teacherName: c.teacherDisplayName,
    subjectName: c.subjectName,
    status: c.status,
  }));

  const normalizedClassFilter = (filters.classCodes || [])
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  const normalizedTeacherFilter = (filters.teacherNames || [])
    .map((t) => normalizeTeacherLookupKey(t))
    .filter(Boolean);

  const includeInactive = filters.includeInactiveClasses === true;
  const selectedClasses = allClasses.filter((cls) => {
    const matchClass =
      normalizedClassFilter.length === 0 || normalizedClassFilter.includes(cls.classCode);
    const matchTeacher =
      normalizedTeacherFilter.length === 0 ||
      normalizedTeacherFilter.includes(cls.teacherLookupKey);
    const matchActive =
      includeInactive || normalizedClassFilter.includes(cls.classCode) || cls.status === 'active';
    return matchClass && matchTeacher && matchActive;
  });
  const selectedClassCodes = new Set(selectedClasses.map((c) => c.classCode));
  const classRecordByCode = new Map(selectedClasses.map((c) => [c.classCode, c]));
  const hasPilotFilter = normalizedClassFilter.length > 0 || normalizedTeacherFilter.length > 0;
  const shouldFilterBySelectedClasses =
    hasPilotFilter || selectedClasses.length < allClasses.length;

  // Pre-parse finance invoices so fallback enrollment dates can consult earliest billing period.
  const { financePreview, invoices } = parseFinanceInvoicesAndPreview(
    workbook,
    selectedClassCodes,
    shouldFilterBySelectedClasses
  );
  const earliestBillingByStudentClass = new Map<string, string>();
  for (const inv of invoices) {
    const key = `${inv.studentCode}|${inv.classCode}`;
    const prev = earliestBillingByStudentClass.get(key);
    if (!prev || inv.billingPeriod < prev) {
      earliestBillingByStudentClass.set(key, inv.billingPeriod);
    }
  }
  const teacherSheetDateMap = buildTeacherSheetEnrollmentDateMap(workbook, selectedClasses);

  // 2. Parse ĐĂNG KÝ HỌC
  const enrollmentSheet = workbook.getWorksheet('ĐĂNG KÝ HỌC');
  if (!enrollmentSheet) {
    throw new Error("Thiếu sheet 'ĐĂNG KÝ HỌC' trong file Tong_Hop");
  }
  const enrollmentHeader = findHeaderRow(enrollmentSheet, ['Mã HS', 'Mã lớp', 'Nhập học']);
  if (!enrollmentHeader) {
    throw new Error("Không tìm thấy dòng tiêu đề hợp lệ trong sheet 'ĐĂNG KÝ HỌC'");
  }

  const allEnrollments: ParsedEnrollmentRecord[] = [];
  const referencedStudentCodes = new Set<string>();

  for (let r = enrollmentHeader.rowNumber + 1; r <= enrollmentSheet.rowCount; r++) {
    const rawStudentCode = cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Mã HS');
    const studentName = asTrimmedString(
      cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Họ và tên')
    );
    const classCode = asTrimmedString(
      cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Mã lớp')
    ).toUpperCase();

    if (!asTrimmedString(rawStudentCode) && !studentName && !classCode) continue;
    if (shouldFilterBySelectedClasses && !selectedClassCodes.has(classCode)) continue;

    const codeInfo = normalizeStudentCode(rawStudentCode);
    if (!codeInfo.valid || !codeInfo.normalized) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Mã HS',
        severity: 'error',
        code: 'INVALID_STUDENT_CODE',
        message: `Mã học sinh không hợp lệ: "${codeInfo.raw || '(trống)'}"`,
        value: codeInfo.raw,
      });
      continue;
    }

    if (!classCode || !seenClassCodes.has(classCode)) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Mã lớp',
        severity: 'error',
        code: 'UNKNOWN_CLASS_CODE',
        message: `Mã lớp "${classCode || '(trống)'}" không tồn tại trong DANH MỤC LỚP`,
        value: classCode,
      });
      continue;
    }

    const endInfo = normalizeTongHopDate(
      cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Kết thúc')
    );
    if (!endInfo.valid) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Kết thúc',
        severity: 'error',
        code: 'INVALID_END_DATE',
        message: `Ngày kết thúc không hợp lệ: "${endInfo.raw}"`,
        value: endInfo.raw,
      });
      continue;
    }

    const startInfo = normalizeTongHopDate(
      cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Nhập học')
    );
    let resolvedStartDate = startInfo.iso;
    if (!startInfo.valid || !resolvedStartDate) {
      if (startInfo.raw) {
        issues.push({
          sheet: 'ĐĂNG KÝ HỌC',
          row: r,
          field: 'Nhập học',
          severity: 'error',
          code: 'INVALID_ENROLLMENT_DATE',
          message: `Ngày nhập học không hợp lệ: "${startInfo.raw}"`,
          value: startInfo.raw,
        });
        continue;
      }

      const classRecord = classRecordByCode.get(classCode);
      const sheetKey = classRecord?.sourceSheetName
        ? normalizeVietnameseText(classRecord.sourceSheetName)
        : '';
      const byCode = sheetKey
        ? teacherSheetDateMap.get(`${sheetKey}|code:${codeInfo.normalized}`)
        : undefined;
      const byName =
        !byCode && sheetKey && studentName
          ? teacherSheetDateMap.get(`${sheetKey}|name:${normalizeVietnameseText(studentName)}`)
          : undefined;
      const byBilling = earliestBillingByStudentClass.get(`${codeInfo.normalized}|${classCode}`);
      const byEnd = endInfo.iso ? `${endInfo.iso.slice(0, 7)}-01` : undefined;
      const yearMatch = classRecord?.academicYear?.match(/^(\d{4})/);
      const defaultStart = `${yearMatch ? yearMatch[1] : '2026'}-06-01`;

      let fallbackSource = '';
      if (byCode) {
        resolvedStartDate = byCode;
        fallbackSource = `sheet lớp "${classRecord?.sourceSheetName}" (theo Mã HS)`;
      } else if (byName) {
        resolvedStartDate = byName;
        fallbackSource = `sheet lớp "${classRecord?.sourceSheetName}" (theo họ tên)`;
      } else if (byBilling) {
        resolvedStartDate = byBilling;
        fallbackSource = 'kỳ học phí sớm nhất trong PROD LẬP HỌC PHÍ';
      } else if (byEnd) {
        resolvedStartDate = byEnd;
        fallbackSource = 'tháng của ngày kết thúc';
      } else {
        resolvedStartDate = defaultStart;
        fallbackSource = 'đầu năm học mặc định';
      }

      if (endInfo.iso && resolvedStartDate > endInfo.iso) {
        resolvedStartDate = endInfo.iso;
      }

      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Nhập học',
        severity: 'warning',
        code: 'FALLBACK_ENROLLMENT_DATE',
        message: `Thiếu ngày nhập học cho ${codeInfo.normalized} (${classCode}), lấy ${resolvedStartDate} từ ${fallbackSource}`,
        value: resolvedStartDate,
      });
    }

    let effectiveEndDate = endInfo.iso;
    if (effectiveEndDate && effectiveEndDate < resolvedStartDate) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Kết thúc',
        severity: 'error',
        code: 'END_BEFORE_START',
        message: `Ngày kết thúc (${effectiveEndDate}) nhỏ hơn ngày nhập học (${resolvedStartDate})`,
      });
      continue;
    }

    const statusInfo = mapEnrollmentStatus(
      cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Trạng thái')
    );
    if (!statusInfo.valid) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Trạng thái',
        severity: 'warning',
        code: 'UNKNOWN_ENROLLMENT_STATUS',
        message: `Trạng thái "${statusInfo.raw}" chưa chuẩn, mặc định ánh xạ thành Đang học`,
        value: statusInfo.raw,
      });
    }

    if (statusInfo.status !== 'enrolled' && !effectiveEndDate) {
      effectiveEndDate = resolvedStartDate;
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: r,
        field: 'Kết thúc',
        severity: 'warning',
        code: 'DEFAULT_END_DATE',
        message: `Ghi danh trạng thái "${statusInfo.raw}" thiếu ngày kết thúc, tạm dùng ${resolvedStartDate}`,
      });
    }

    referencedStudentCodes.add(codeInfo.normalized);
    allEnrollments.push({
      rowNumber: r,
      rawStudentCode: codeInfo.raw,
      studentCode: codeInfo.normalized,
      studentName,
      classCode,
      teacherDisplayName: asTrimmedString(
        cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Giáo viên')
      ),
      enrollmentDate: resolvedStartDate,
      endDate: effectiveEndDate,
      rawStatus: statusInfo.raw,
      mappedStatus: statusInfo.status,
      notes:
        asTrimmedString(cellByCol(enrollmentSheet, r, enrollmentHeader.colMap, 'Ghi chú')) || null,
    });
  }

  // 3. Parse HỌC SINH
  const studentSheet = workbook.getWorksheet('HỌC SINH');
  if (!studentSheet) {
    throw new Error("Thiếu sheet 'HỌC SINH' trong file Tong_Hop");
  }
  const studentHeader = findHeaderRow(studentSheet, ['Mã HS', 'Họ và tên']);
  if (!studentHeader) {
    throw new Error("Không tìm thấy dòng tiêu đề hợp lệ trong sheet 'HỌC SINH'");
  }

  const parsedStudents: ParsedStudentRecord[] = [];
  const seenStudentCodes = new Map<string, number>();

  for (let r = studentHeader.rowNumber + 1; r <= studentSheet.rowCount; r++) {
    const rawCodeVal = cellByCol(studentSheet, r, studentHeader.colMap, 'Mã HS');
    const fullName = asTrimmedString(cellByCol(studentSheet, r, studentHeader.colMap, 'Họ và tên'));
    if (!asTrimmedString(rawCodeVal) && !fullName) continue;

    const codeInfo = normalizeStudentCode(rawCodeVal);
    if (!codeInfo.valid || !codeInfo.normalized) {
      if (!shouldFilterBySelectedClasses) {
        issues.push({
          sheet: 'HỌC SINH',
          row: r,
          field: 'Mã HS',
          severity: 'error',
          code: 'INVALID_STUDENT_CODE',
          message: `Mã học sinh không hợp lệ: "${codeInfo.raw || '(trống)'}"`,
          value: codeInfo.raw,
        });
      }
      continue;
    }

    if (shouldFilterBySelectedClasses && !referencedStudentCodes.has(codeInfo.normalized)) {
      continue;
    }

    if (!fullName) {
      issues.push({
        sheet: 'HỌC SINH',
        row: r,
        field: 'Họ và tên',
        severity: 'error',
        code: 'MISSING_FULL_NAME',
        message: `Học sinh ${codeInfo.raw} bị thiếu họ và tên`,
      });
      continue;
    }

    if (seenStudentCodes.has(codeInfo.normalized)) {
      issues.push({
        sheet: 'HỌC SINH',
        row: r,
        field: 'Mã HS',
        severity: 'error',
        code: 'DUPLICATE_STUDENT_CODE',
        message: `Trùng Mã HS ${codeInfo.raw} với dòng ${seenStudentCodes.get(codeInfo.normalized)}`,
        value: codeInfo.raw,
      });
      continue;
    }
    seenStudentCodes.set(codeInfo.normalized, r);

    const phoneInfo = normalizePhoneVN(cellByCol(studentSheet, r, studentHeader.colMap, 'SĐT PH'));
    if (phoneInfo.status === 'invalid') {
      issues.push({
        sheet: 'HỌC SINH',
        row: r,
        field: 'SĐT PH',
        severity: 'warning',
        code: 'INVALID_PHONE',
        message: `${codeInfo.raw} (${fullName}): ${phoneInfo.note}. Sẽ bỏ qua SĐT và không tự liên kết phụ huynh.`,
        value: phoneInfo.raw,
      });
    } else if (phoneInfo.status === 'empty') {
      issues.push({
        sheet: 'HỌC SINH',
        row: r,
        field: 'SĐT PH',
        severity: 'warning',
        code: 'MISSING_PHONE',
        message: `${codeInfo.raw} (${fullName}) chưa có SĐT phụ huynh`,
      });
    }

    const rawNationalId = asTrimmedString(
      cellByCol(studentSheet, r, studentHeader.colMap, 'Mã định danh')
    );
    const nationalId = rawNationalId ? rawNationalId.replace(/\s+/g, '') : null;

    parsedStudents.push({
      rowNumber: r,
      rawCode: codeInfo.raw,
      studentCode: codeInfo.normalized,
      legacyCode: codeInfo.legacyShort,
      fullName,
      phone: phoneInfo.normalized,
      rawPhone: phoneInfo.raw,
      zaloName:
        asTrimmedString(cellByCol(studentSheet, r, studentHeader.colMap, 'Zalo PH')) || null,
      nationalId,
      address: asTrimmedString(cellByCol(studentSheet, r, studentHeader.colMap, 'Địa chỉ')) || null,
      school: asTrimmedString(cellByCol(studentSheet, r, studentHeader.colMap, 'Trường')) || null,
      sheetWarning:
        asTrimmedString(cellByCol(studentSheet, r, studentHeader.colMap, 'Cảnh báo')) || null,
    });
  }

  // Flag enrollment rows referencing student codes missing from HỌC SINH
  const parsedStudentCodeSet = new Set(parsedStudents.map((s) => s.studentCode));
  for (const enr of allEnrollments) {
    if (!parsedStudentCodeSet.has(enr.studentCode)) {
      issues.push({
        sheet: 'ĐĂNG KÝ HỌC',
        row: enr.rowNumber,
        field: 'Mã HS',
        severity: 'error',
        code: 'STUDENT_NOT_IN_MASTER',
        message: `Học sinh ${enr.rawStudentCode} (${enr.studentName}) có trong ĐĂNG KÝ HỌC nhưng không có bản ghi hợp lệ ở HỌC SINH`,
        value: enr.rawStudentCode,
      });
    }
  }

  // Detect potential in-file duplicate students by normalized name (+ phone)
  const byNameGroups = new Map<string, ParsedStudentRecord[]>();
  for (const stu of parsedStudents) {
    const key = normalizeVietnameseText(stu.fullName);
    const group = byNameGroups.get(key) || [];
    group.push(stu);
    byNameGroups.set(key, group);
  }
  const inFileDuplicateGroups: TongHopParsedWorkbook['inFileDuplicateGroups'] = [];
  for (const [nameKey, group] of byNameGroups.entries()) {
    if (group.length > 1) {
      const phones = group.map((g) => g.phone).filter(Boolean);
      const samePhone = phones.length > 1 && new Set(phones).size < phones.length;
      inFileDuplicateGroups.push({
        key: nameKey,
        reason: samePhone ? 'phone_and_name' : 'full_name',
        rows: group.map((g) => g.rowNumber),
        studentCodes: group.map((g) => g.rawCode),
        fullName: group[0]!.fullName,
      });
    }
  }

  return {
    fileHash,
    availableClasses,
    availableTeachers,
    appliedFilters: {
      classCodes: normalizedClassFilter,
      teacherNames: filters.teacherNames || [],
      ...(includeInactive ? { includeInactiveClasses: true } : {}),
    },
    students: parsedStudents,
    classes: selectedClasses,
    enrollments: allEnrollments.filter((e) => parsedStudentCodeSet.has(e.studentCode)),
    invoices,
    issues,
    inFileDuplicateGroups,
    financePreview,
  };
}

function buildTeacherSheetEnrollmentDateMap(
  workbook: ExcelJS.Workbook,
  selectedClasses: ParsedClassRecord[]
): Map<string, string> {
  const result = new Map<string, string>();
  const sourceNames = Array.from(
    new Set(selectedClasses.map((c) => c.sourceSheetName).filter((s): s is string => Boolean(s)))
  );
  if (sourceNames.length === 0) return result;

  const setEarliest = (key: string, iso: string) => {
    const existing = result.get(key);
    if (!existing || iso < existing) {
      result.set(key, iso);
    }
  };

  for (const sourceName of sourceNames) {
    const sheetKey = normalizeVietnameseText(sourceName);
    const candidates = workbook.worksheets.filter((ws) => {
      const wsNorm = normalizeVietnameseText(ws.name);
      return (
        wsNorm === sheetKey ||
        (wsNorm.startsWith('prod') && wsNorm.includes(sheetKey.replace(/^\d+\.\s*/, '')))
      );
    });

    for (const ws of candidates) {
      let dateCol = -1;
      let nameCol = -1;
      let codeCol = -1;

      for (let r = 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const col1 = normalizeVietnameseText(asTrimmedString(unwrapCell(row.getCell(1).value)));
        if (col1 === 'stt') {
          dateCol = -1;
          nameCol = -1;
          codeCol = -1;
          row.eachCell((cell, col) => {
            const headerNorm = normalizeVietnameseText(asTrimmedString(unwrapCell(cell.value)));
            if (headerNorm === 'nhap hoc' || headerNorm.includes('ngay nhap hoc')) {
              dateCol = col;
            } else if (headerNorm.includes('ho va ten') || headerNorm === 'ho ten') {
              nameCol = col;
            } else if (headerNorm === 'ma hs' || headerNorm === 'ma hoc sinh') {
              codeCol = col;
            }
          });
          continue;
        }

        if (dateCol <= 0) continue;
        const parsedDate = normalizeTongHopDate(unwrapCell(row.getCell(dateCol).value));
        if (!parsedDate.valid || !parsedDate.iso) continue;

        if (codeCol > 0) {
          const codeInfo = normalizeStudentCode(unwrapCell(row.getCell(codeCol).value));
          if (codeInfo.valid && codeInfo.normalized) {
            setEarliest(`${sheetKey}|code:${codeInfo.normalized}`, parsedDate.iso);
          }
        }
        if (nameCol > 0) {
          const fullName = asTrimmedString(unwrapCell(row.getCell(nameCol).value));
          if (fullName) {
            setEarliest(`${sheetKey}|name:${normalizeVietnameseText(fullName)}`, parsedDate.iso);
          }
        }
      }
    }
  }

  return result;
}

function normalizeTongHopBillingMonth(raw: unknown): {
  billingMonth: string;
  billingPeriod: string;
} | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const iso = raw.toISOString().slice(0, 7);
    return { billingMonth: iso, billingPeriod: `${iso}-01` };
  }
  const str = asTrimmedString(raw);
  if (!str) return null;

  const my = str.match(/^(\d{1,2})[/-](\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const year = my[2]!;
    if (month >= 1 && month <= 12) {
      const mStr = String(month).padStart(2, '0');
      return { billingMonth: `${year}-${mStr}`, billingPeriod: `${year}-${mStr}-01` };
    }
  }

  const ym = str.match(/^(\d{4})[/-](\d{1,2})(?:[/-]\d{1,2})?/);
  if (ym) {
    const year = ym[1]!;
    const month = Number(ym[2]);
    if (month >= 1 && month <= 12) {
      const mStr = String(month).padStart(2, '0');
      return { billingMonth: `${year}-${mStr}`, billingPeriod: `${year}-${mStr}-01` };
    }
  }

  const dateParsed = normalizeTongHopDate(raw);
  if (dateParsed.valid && dateParsed.iso) {
    const ymPrefix = dateParsed.iso.slice(0, 7);
    return { billingMonth: ymPrefix, billingPeriod: `${ymPrefix}-01` };
  }

  return null;
}

function parseFinanceInvoicesAndPreview(
  workbook: ExcelJS.Workbook,
  selectedClassCodes: Set<string>,
  hasPilotFilter: boolean
): {
  financePreview: ParsedFinancePreviewSummary;
  invoices: ParsedInvoiceRecord[];
} {
  const invoiceSheet = workbook.getWorksheet('PROD LẬP HỌC PHÍ');
  const paymentSheet = workbook.getWorksheet('PROD THU TIỀN');
  const accountingSheet = workbook.getWorksheet('PROD KẾ TOÁN VẬN HÀNH');

  if (!invoiceSheet && !paymentSheet) {
    return {
      financePreview: {
        hasFinanceSheets: false,
        approvedInvoiceCount: 0,
        unapprovedInvoiceCount: 0,
        totalApprovedTuition: 0,
        confirmedPaymentCount: 0,
        totalConfirmedCollected: 0,
        estimatedOutstanding: 0,
      },
      invoices: [],
    };
  }

  // Authoritative post-adjustment tuition amounts ([KT17] cancellations & adjustments)
  const accountingByItemCode = new Map<string, { amount: number; note: string | null }>();
  if (accountingSheet) {
    const accHeader = findHeaderRow(accountingSheet, ['Mã khoản', 'Phải thu']);
    if (accHeader) {
      for (let r = accHeader.rowNumber + 1; r <= accountingSheet.rowCount; r++) {
        const itemCode = asTrimmedString(
          cellByCol(accountingSheet, r, accHeader.colMap, 'Mã khoản')
        );
        if (!itemCode) continue;
        const rawAmount = cellByCol(accountingSheet, r, accHeader.colMap, 'Phải thu');
        const parsedAmount =
          rawAmount === null || rawAmount === undefined || rawAmount === ''
            ? Number.NaN
            : Number(rawAmount);
        if (!Number.isFinite(parsedAmount) || parsedAmount < 0) continue;
        const accNote = asTrimmedString(
          cellByCol(accountingSheet, r, accHeader.colMap, 'Cảnh báo / ghi chú')
        ).replace(/\s+/g, ' ');
        accountingByItemCode.set(itemCode, {
          amount: parsedAmount,
          note: accNote || null,
        });
      }
    }
  }

  const confirmedByItemCode = new Map<string, number>();
  const paymentRows: Array<{ itemCode: string; amount: number }> = [];

  if (paymentSheet) {
    const header = findHeaderRow(paymentSheet, [
      'Mã giao dịch',
      'Mã khoản',
      'Số tiền nhận',
      'Trạng thái',
    ]);
    if (header) {
      for (let r = header.rowNumber + 1; r <= paymentSheet.rowCount; r++) {
        const txCode = asTrimmedString(cellByCol(paymentSheet, r, header.colMap, 'Mã giao dịch'));
        const itemCode = asTrimmedString(cellByCol(paymentSheet, r, header.colMap, 'Mã khoản'));
        if (!txCode && !itemCode) continue;

        const status = normalizeVietnameseText(
          asTrimmedString(cellByCol(paymentSheet, r, header.colMap, 'Trạng thái'))
        );
        const amount = Number(cellByCol(paymentSheet, r, header.colMap, 'Số tiền nhận')) || 0;
        if (status === 'da chot' && amount > 0) {
          paymentRows.push({ itemCode, amount });
          if (itemCode) {
            confirmedByItemCode.set(itemCode, (confirmedByItemCode.get(itemCode) || 0) + amount);
          }
        }
      }
    }
  }

  let approvedInvoiceCount = 0;
  let unapprovedInvoiceCount = 0;
  let totalApprovedTuition = 0;
  const approvedInvoiceKeys = new Set<string>();
  const invoices: ParsedInvoiceRecord[] = [];
  const seenItemCodes = new Set<string>();

  if (invoiceSheet) {
    const header = findHeaderRow(invoiceSheet, [
      'Mã HS',
      'Lớp',
      'Phải thu đã duyệt',
      'Duyệt học phí',
      'Mã khoản',
    ]);
    if (header) {
      for (let r = header.rowNumber + 1; r <= invoiceSheet.rowCount; r++) {
        const classCode = asTrimmedString(
          cellByCol(invoiceSheet, r, header.colMap, 'Lớp')
        ).toUpperCase();
        const itemCode = asTrimmedString(cellByCol(invoiceSheet, r, header.colMap, 'Mã khoản'));
        if (!classCode && !itemCode) continue;
        if (hasPilotFilter && !selectedClassCodes.has(classCode)) continue;

        const approval = normalizeVietnameseText(
          asTrimmedString(cellByCol(invoiceSheet, r, header.colMap, 'Duyệt học phí'))
        );
        const accounting = itemCode ? accountingByItemCode.get(itemCode) : undefined;
        const amount = accounting
          ? accounting.amount
          : Number(cellByCol(invoiceSheet, r, header.colMap, 'Phải thu đã duyệt')) || 0;
        if (approval === 'chot' && amount > 0 && itemCode) {
          approvedInvoiceCount += 1;
          totalApprovedTuition += amount;
          approvedInvoiceKeys.add(itemCode);

          const rawStudentCode = asTrimmedString(
            cellByCol(invoiceSheet, r, header.colMap, 'Mã HS')
          ).toUpperCase();
          const codeInfo = normalizeStudentCode(rawStudentCode);
          const monthInfo = normalizeTongHopBillingMonth(
            cellByCol(invoiceSheet, r, header.colMap, 'Tháng')
          );
          if (codeInfo.valid && codeInfo.normalized && monthInfo && !seenItemCodes.has(itemCode)) {
            seenItemCodes.add(itemCode);
            const paidAmount = Math.min(amount, confirmedByItemCode.get(itemCode) || 0);
            const remainingDebt = Math.max(0, amount - paidAmount);
            const status: ParsedInvoiceRecord['status'] =
              remainingDebt === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'pending';
            const baseNote = asTrimmedString(cellByCol(invoiceSheet, r, header.colMap, 'Ghi chú'));
            const mergedNote =
              accounting?.note && !baseNote.includes(accounting.note)
                ? baseNote
                  ? `${baseNote} — ${accounting.note}`
                  : accounting.note
                : baseNote || null;
            invoices.push({
              rowNumber: r,
              itemCode,
              billingMonth: monthInfo.billingMonth,
              billingPeriod: monthInfo.billingPeriod,
              studentCode: codeInfo.normalized,
              rawStudentCode,
              studentName: asTrimmedString(cellByCol(invoiceSheet, r, header.colMap, 'Họ và tên')),
              classCode,
              teacherName: asTrimmedString(cellByCol(invoiceSheet, r, header.colMap, 'Giáo viên')),
              totalAmount: amount,
              paidAmount,
              remainingDebt,
              status,
              note: mergedNote,
            });
          }
        } else if (approval === 'chot' && accounting && accounting.amount === 0 && itemCode) {
          // Cancelled via [KT17] in PROD KẾ TOÁN VẬN HÀNH — intentionally excluded
          continue;
        } else if (classCode) {
          unapprovedInvoiceCount += 1;
        }
      }
    }
  }

  let confirmedPaymentCount = 0;
  let totalConfirmedCollected = 0;
  for (const row of paymentRows) {
    if (hasPilotFilter && approvedInvoiceKeys.size > 0 && !approvedInvoiceKeys.has(row.itemCode)) {
      continue;
    }
    confirmedPaymentCount += 1;
    totalConfirmedCollected += row.amount;
  }

  return {
    financePreview: {
      hasFinanceSheets: true,
      approvedInvoiceCount,
      unapprovedInvoiceCount,
      totalApprovedTuition,
      confirmedPaymentCount,
      totalConfirmedCollected,
      estimatedOutstanding: Math.max(0, totalApprovedTuition - totalConfirmedCollected),
    },
    invoices,
  };
}
