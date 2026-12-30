import { AuthorizationError, ValidationError } from '@/lib/api/errors';
import { resolveServerPermission } from '@/lib/auth/permissionResolver';
import {
  buildSafeGoogleSheetExportUrl,
  MAX_TONG_HOP_FILE_BYTES,
  parseTongHopWorkbook,
  type TongHopParsedWorkbook,
} from './tongHopParser';

export async function assertTongHopImportPermissions(
  user: {
    id: string;
    role: string;
  },
  options?: { requireFinanceManage?: boolean }
): Promise<void> {
  const [canManageClasses, canManageEnrollments, canManageFinance] = await Promise.all([
    resolveServerPermission(user.id, user.role, 'classes.manage'),
    resolveServerPermission(user.id, user.role, 'enrollments.manage'),
    options?.requireFinanceManage
      ? resolveServerPermission(user.id, user.role, 'finance.manage')
      : Promise.resolve(true),
  ]);

  if (!canManageClasses || !canManageEnrollments) {
    throw new AuthorizationError(
      'Bạn không có đủ quyền quản lý lớp và ghi danh để nhập dữ liệu Tong_Hop.'
    );
  }

  if (options?.requireFinanceManage && !canManageFinance) {
    throw new AuthorizationError(
      'Bạn cần quyền quản lý tài chính (finance.manage) để nhập dữ liệu hóa đơn.'
    );
  }
}

function parseFilterList(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      // fall through to comma split
    }
  }
  return trimmed
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export async function loadParsedTongHopFromRequest(request: Request): Promise<{
  parsed: TongHopParsedWorkbook;
  fileName: string;
  fileSize: number;
  importInvoices: boolean;
}> {
  const form = await request.formData();
  const fileEntry = form.get('file');
  const sheetUrlEntry = form.get('sheetUrl');
  const classCodes = parseFilterList(form.get('classCodes'));
  const teacherNames = parseFilterList(form.get('teacherNames'));
  const importInvoicesRaw = form.get('importInvoices');
  const importInvoices = importInvoicesRaw === 'true' || importInvoicesRaw === '1';

  let buffer: Buffer;
  let fileName: string;

  if (fileEntry instanceof File && fileEntry.size > 0) {
    if (!fileEntry.name.toLowerCase().endsWith('.xlsx')) {
      throw new ValidationError('Chỉ hỗ trợ file Excel định dạng .xlsx xuất từ Tong_Hop.');
    }
    if (fileEntry.size > MAX_TONG_HOP_FILE_BYTES) {
      throw new ValidationError('File .xlsx vượt quá giới hạn 25 MB.');
    }
    buffer = Buffer.from(await fileEntry.arrayBuffer());
    fileName = fileEntry.name;
  } else if (typeof sheetUrlEntry === 'string' && sheetUrlEntry.trim()) {
    let exportUrl: string;
    try {
      exportUrl = buildSafeGoogleSheetExportUrl(sheetUrlEntry);
    } catch (err) {
      throw new ValidationError(
        err instanceof Error ? err.message : 'URL Google Sheet không hợp lệ'
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const response = await fetch(exportUrl, { signal: controller.signal });
      if (!response.ok) {
        throw new ValidationError(
          `Không thể tải Google Sheet (HTTP ${response.status}). Nếu file ở chế độ riêng tư, vui lòng tải xuống .xlsx rồi upload trực tiếp.`
        );
      }
      const arr = await response.arrayBuffer();
      if (arr.byteLength > MAX_TONG_HOP_FILE_BYTES) {
        throw new ValidationError('Google Sheet tải về vượt quá giới hạn 25 MB.');
      }
      buffer = Buffer.from(arr);
      fileName = 'google_sheet_tong_hop.xlsx';
    } catch (err) {
      if (err instanceof ValidationError) throw err;
      throw new ValidationError(
        'Không thể kết nối tải Google Sheet. Vui lòng xuất file .xlsx và upload trực tiếp.'
      );
    } finally {
      clearTimeout(timer);
    }
  } else {
    throw new ValidationError('Vui lòng chọn file .xlsx hoặc nhập URL Google Sheet công khai.');
  }

  let parsed: TongHopParsedWorkbook;
  try {
    parsed = await parseTongHopWorkbook(buffer, { classCodes, teacherNames });
  } catch (err) {
    throw new ValidationError(
      err instanceof Error ? err.message : 'Không thể phân tích cấu trúc workbook Tong_Hop.'
    );
  }

  return { parsed, fileName, fileSize: buffer.length, importInvoices };
}
