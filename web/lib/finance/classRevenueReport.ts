import { encodeCsvRow } from '@/lib/export/csv';

export interface ClassRevenueInputClass {
  id: string;
  name: string;
  teacher_id?: string | null;
  teacher_name?: string | null;
}

export interface ClassRevenueInputInvoice {
  id: string;
  class_id?: string | null;
  total_amount: number | string | null;
  paid_amount: number | string | null;
  status: string;
}

export interface ClassRevenueRow {
  classId: string;
  className: string;
  teacherId: string;
  teacherName: string;
  invoiceCount: number;
  paidCount: number;
  unpaidCount: number;
  totalInvoiced: number;
  totalPaid: number;
  totalDebt: number;
  collectionRate: number;
}

export interface TeacherRevenueRow {
  teacherId: string;
  teacherName: string;
  classCount: number;
  invoiceCount: number;
  paidCount: number;
  unpaidCount: number;
  totalInvoiced: number;
  totalPaid: number;
  totalDebt: number;
  collectionRate: number;
}

export interface ClassRevenueSummary {
  byClass: ClassRevenueRow[];
  byTeacher: TeacherRevenueRow[];
  totals: {
    invoiceCount: number;
    paidCount: number;
    unpaidCount: number;
    totalInvoiced: number;
    totalPaid: number;
    totalDebt: number;
    collectionRate: number;
  };
}

function calcRate(paid: number, invoiced: number): number {
  if (invoiced <= 0) return 0;
  return Math.round((paid / invoiced) * 1000) / 10;
}

export function aggregateClassAndTeacherRevenue({
  classes,
  invoices,
}: {
  classes: ClassRevenueInputClass[];
  invoices: ClassRevenueInputInvoice[];
}): ClassRevenueSummary {
  const classMap = new Map<string, ClassRevenueRow>();

  for (const cls of classes) {
    classMap.set(cls.id, {
      classId: cls.id,
      className: cls.name,
      teacherId: cls.teacher_id || 'unassigned',
      teacherName: cls.teacher_name || 'Chưa phân công',
      invoiceCount: 0,
      paidCount: 0,
      unpaidCount: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      totalDebt: 0,
      collectionRate: 0,
    });
  }

  for (const inv of invoices) {
    if (inv.status === 'cancelled') continue;

    const key = inv.class_id || 'unassigned';
    let row = classMap.get(key);
    if (!row) {
      row = {
        classId: key,
        className: key === 'unassigned' ? 'Chưa gắn lớp' : key,
        teacherId: 'unassigned',
        teacherName: 'Chưa phân công',
        invoiceCount: 0,
        paidCount: 0,
        unpaidCount: 0,
        totalInvoiced: 0,
        totalPaid: 0,
        totalDebt: 0,
        collectionRate: 0,
      };
      classMap.set(key, row);
    }

    const total = Number(inv.total_amount || 0);
    const paid = Number(inv.paid_amount || 0);
    const debt = Math.max(0, total - paid);

    row.invoiceCount += 1;
    if (inv.status === 'paid' || debt === 0) {
      row.paidCount += 1;
    } else {
      row.unpaidCount += 1;
    }
    row.totalInvoiced += total;
    row.totalPaid += paid;
    row.totalDebt += debt;
  }

  const byClass = Array.from(classMap.values())
    .filter((row) => row.invoiceCount > 0)
    .map((row) => ({
      ...row,
      collectionRate: calcRate(row.totalPaid, row.totalInvoiced),
    }))
    .sort((a, b) => b.totalDebt - a.totalDebt || a.className.localeCompare(b.className, 'vi'));

  const teacherMap = new Map<string, TeacherRevenueRow>();
  for (const clsRow of byClass) {
    let tRow = teacherMap.get(clsRow.teacherId);
    if (!tRow) {
      tRow = {
        teacherId: clsRow.teacherId,
        teacherName: clsRow.teacherName,
        classCount: 0,
        invoiceCount: 0,
        paidCount: 0,
        unpaidCount: 0,
        totalInvoiced: 0,
        totalPaid: 0,
        totalDebt: 0,
        collectionRate: 0,
      };
      teacherMap.set(clsRow.teacherId, tRow);
    }
    tRow.classCount += 1;
    tRow.invoiceCount += clsRow.invoiceCount;
    tRow.paidCount += clsRow.paidCount;
    tRow.unpaidCount += clsRow.unpaidCount;
    tRow.totalInvoiced += clsRow.totalInvoiced;
    tRow.totalPaid += clsRow.totalPaid;
    tRow.totalDebt += clsRow.totalDebt;
  }

  const byTeacher = Array.from(teacherMap.values())
    .map((row) => ({
      ...row,
      collectionRate: calcRate(row.totalPaid, row.totalInvoiced),
    }))
    .sort(
      (a, b) =>
        b.totalInvoiced - a.totalInvoiced || a.teacherName.localeCompare(b.teacherName, 'vi')
    );

  const totals = byClass.reduce(
    (acc, row) => ({
      invoiceCount: acc.invoiceCount + row.invoiceCount,
      paidCount: acc.paidCount + row.paidCount,
      unpaidCount: acc.unpaidCount + row.unpaidCount,
      totalInvoiced: acc.totalInvoiced + row.totalInvoiced,
      totalPaid: acc.totalPaid + row.totalPaid,
      totalDebt: acc.totalDebt + row.totalDebt,
      collectionRate: 0,
    }),
    {
      invoiceCount: 0,
      paidCount: 0,
      unpaidCount: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      totalDebt: 0,
      collectionRate: 0,
    }
  );
  totals.collectionRate = calcRate(totals.totalPaid, totals.totalInvoiced);

  return { byClass, byTeacher, totals };
}

export function buildClassRevenueCsv(rows: ClassRevenueRow[]): string {
  const header = encodeCsvRow([
    'Lớp học',
    'Giáo viên',
    'Tổng hóa đơn',
    'Đã đóng đủ',
    'Còn nợ',
    'Phải thu (VNĐ)',
    'Đã thu (VNĐ)',
    'Còn nợ (VNĐ)',
    'Tỷ lệ thu (%)',
  ]);
  const lines = rows.map((r) =>
    encodeCsvRow([
      r.className,
      r.teacherName,
      r.invoiceCount,
      r.paidCount,
      r.unpaidCount,
      r.totalInvoiced,
      r.totalPaid,
      r.totalDebt,
      r.collectionRate,
    ])
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}

export function buildTeacherRevenueCsv(rows: TeacherRevenueRow[]): string {
  const header = encodeCsvRow([
    'Giáo viên',
    'Số lớp',
    'Tổng hóa đơn',
    'Đã đóng đủ',
    'Còn nợ',
    'Phải thu (VNĐ)',
    'Đã thu (VNĐ)',
    'Còn nợ (VNĐ)',
    'Tỷ lệ thu (%)',
  ]);
  const lines = rows.map((r) =>
    encodeCsvRow([
      r.teacherName,
      r.classCount,
      r.invoiceCount,
      r.paidCount,
      r.unpaidCount,
      r.totalInvoiced,
      r.totalPaid,
      r.totalDebt,
      r.collectionRate,
    ])
  );
  return `\uFEFF${[header, ...lines].join('\r\n')}`;
}
