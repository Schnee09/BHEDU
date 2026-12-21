import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { buildSafeGoogleSheetExportUrl, parseTongHopWorkbook } from '@/lib/imports/tongHopParser';
import { fetchAllPages } from '@/lib/supabase/paginate';
import {
  normalizeClassCode,
  reconcileTongHopInvoices,
  type ReconcileInvoiceRow,
} from '@/lib/maintenance/reconcileTongHop';

function loadEnvLocal(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    if (!key) continue;
    let value = (m[2] ?? '').trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function getArgValue(prefix: string): string | undefined {
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : undefined;
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');

async function loadWorkbookBuffer(): Promise<Buffer> {
  const fileArg = getArgValue('--file=');
  const urlArg = getArgValue('--url=');

  if (fileArg) {
    const resolved = path.resolve(fileArg);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Không tìm thấy file workbook: ${resolved}`);
    }
    return fs.readFileSync(resolved);
  }

  if (urlArg) {
    const exportUrl = buildSafeGoogleSheetExportUrl(urlArg);
    const res = await fetch(exportUrl, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) {
      throw new Error(`Không tải được Google Sheet (HTTP ${res.status})`);
    }
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  }

  throw new Error(
    'Thiếu tham số nguồn. Dùng: --file=<duong-dan.xlsx> hoặc --url=<google-sheet-url> [--classes=9T1,9E2] [--month=2026-12] [--include-inactive]'
  );
}

async function main() {
  loadEnvLocal(path.resolve(process.cwd(), '.env.local'));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
  }

  const classesArg = getArgValue('--classes=');
  const classCodes = classesArg
    ? classesArg
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    : undefined;
  const month = getArgValue('--month=');
  const includeInactive = process.argv.includes('--include-inactive');

  const buffer = await loadWorkbookBuffer();
  const parsed = await parseTongHopWorkbook(buffer, {
    includeInactiveClasses: includeInactive,
    classCodes,
  });

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [classes, students, invoices] = await Promise.all([
    fetchAllPages<{ id: string; name: string }>((from, to) =>
      supabase
        .from('classes')
        .select('id, name')
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{ id: string; student_code: string | null }>((from, to) =>
      supabase
        .from('profiles')
        .select('id, student_code')
        .eq('role', 'student')
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAllPages<{
      invoice_number: string;
      student_id: string;
      class_id: string | null;
      billing_period: string | null;
      total_amount: number | string;
      paid_amount: number | string;
      status: string;
    }>((from, to) =>
      supabase
        .from('invoices')
        .select(
          'invoice_number, student_id, class_id, billing_period, total_amount, paid_amount, status'
        )
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ]);

  const classMap = new Map(classes.map((c) => [c.id, c.name]));
  const studentMap = new Map(students.map((s) => [s.id, s.student_code ?? s.id]));

  const wbRows: ReconcileInvoiceRow[] = parsed.invoices.map((inv) => ({
    classCode: inv.classCode,
    billingPeriod: inv.billingPeriod,
    totalAmount: Number(inv.totalAmount),
    paidAmount: Number(inv.paidAmount),
    studentKey: inv.studentCode,
    invoiceNumber: inv.itemCode,
  }));

  const dbRows: ReconcileInvoiceRow[] = invoices.map((inv) => ({
    classCode: inv.class_id ? normalizeClassCode(classMap.get(inv.class_id) ?? '') : '',
    billingPeriod: String(inv.billing_period ?? ''),
    totalAmount: Number(inv.total_amount ?? 0),
    paidAmount: Number(inv.paid_amount ?? 0),
    status: inv.status,
    studentKey: studentMap.get(inv.student_id) ?? inv.student_id,
    invoiceNumber: inv.invoice_number,
  }));

  const report = reconcileTongHopInvoices(wbRows, dbRows, { classCodes, month });

  console.log('=== TỔNG HỢP ĐỐI CHIẾU TONG_HOP_HP ↔ SUPABASE ===');
  console.log({
    classFilter: classCodes ?? 'TẤT CẢ LỚP HOẠT ĐỘNG',
    monthFilter: month ?? 'TẤT CẢ THÁNG',
    classMonthPairs: report.pairCount,
    mismatches: report.mismatches.length,
    duplicateDbKeys: report.duplicateDbKeys.length,
  });

  console.table([
    {
      metric: 'Số hóa đơn (chưa hủy)',
      workbook: report.totals.workbook.count,
      db: report.totals.db.count,
      diff: report.totals.diffCount,
    },
    {
      metric: 'Hóa đơn còn nợ (>0)',
      workbook: report.totals.workbook.openCount,
      db: report.totals.db.openCount,
      diff: report.totals.db.openCount - report.totals.workbook.openCount,
    },
    {
      metric: 'Tổng phải thu (đ)',
      workbook: fmt(report.totals.workbook.billed),
      db: fmt(report.totals.db.billed),
      diff: fmt(report.totals.diffBilled),
    },
    {
      metric: 'Tổng đã thu (đ)',
      workbook: fmt(report.totals.workbook.paid),
      db: fmt(report.totals.db.paid),
      diff: fmt(report.totals.diffPaid),
    },
    {
      metric: 'Tổng công nợ còn lại (đ)',
      workbook: fmt(report.totals.workbook.debt),
      db: fmt(report.totals.db.debt),
      diff: fmt(report.totals.diffDebt),
    },
  ]);

  console.log('\n=== CHI TIẾT THEO THÁNG ===');
  console.table(
    report.byMonth.map((m) => ({
      billingPeriod: m.billingPeriod,
      wbCount: m.wbCount,
      dbCount: m.dbCount,
      wbBilled: fmt(m.wbBilled),
      dbBilled: fmt(m.dbBilled),
      wbPaid: fmt(m.wbPaid),
      dbPaid: fmt(m.dbPaid),
      wbDebt: fmt(m.wbDebt),
      dbDebt: fmt(m.dbDebt),
      diffDebt: fmt(m.diffDebt),
    }))
  );

  if (report.mismatches.length > 0) {
    console.log(`\n=== SAI LỆCH LỚP × THÁNG (${report.mismatches.length}) ===`);
    console.table(
      report.mismatches.slice(0, 40).map((m) => ({
        ...m,
        wbBilled: fmt(m.wbBilled),
        dbBilled: fmt(m.dbBilled),
        wbPaid: fmt(m.wbPaid),
        dbPaid: fmt(m.dbPaid),
        wbDebt: fmt(m.wbDebt),
        dbDebt: fmt(m.dbDebt),
        diffDebt: fmt(m.diffDebt),
      }))
    );
  } else {
    console.log('\nKHỚP TUYỆT ĐỐI: 0 sai lệch trên toàn bộ cặp lớp × tháng.');
  }

  if (report.duplicateDbKeys.length > 0) {
    console.log('\n=== CẢNH BÁO TRÙNG HÓA ĐƠN TRONG DB ===');
    console.log(report.duplicateDbKeys.slice(0, 20));
  }

  if (report.topDebtClasses.length > 0) {
    console.log('\n=== TOP LỚP CÒN CÔNG NỢ ===');
    console.table(
      report.topDebtClasses.map((c) => ({
        classCode: c.classCode,
        dbOpen: c.dbOpen,
        wbOpen: c.wbOpen,
        dbDebt: fmt(c.dbDebt),
        wbDebt: fmt(c.wbDebt),
        diffDebt: fmt(c.diffDebt),
      }))
    );
  }

  if (report.mismatches.length > 0 || report.duplicateDbKeys.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
