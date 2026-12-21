export interface ReconcileInvoiceRow {
  classCode: string;
  billingPeriod: string;
  totalAmount: number;
  paidAmount: number;
  status?: string;
  studentKey?: string;
  invoiceNumber?: string;
}

export interface BucketAggregate {
  count: number;
  billed: number;
  paid: number;
  debt: number;
  openCount: number;
}

export interface ClassMonthMismatch {
  classCode: string;
  billingPeriod: string;
  wbCount: number;
  dbCount: number;
  wbBilled: number;
  dbBilled: number;
  wbPaid: number;
  dbPaid: number;
  wbDebt: number;
  dbDebt: number;
  diffDebt: number;
}

export interface MonthReconciliationRow {
  billingPeriod: string;
  wbCount: number;
  dbCount: number;
  wbBilled: number;
  dbBilled: number;
  wbPaid: number;
  dbPaid: number;
  wbOpen: number;
  dbOpen: number;
  wbDebt: number;
  dbDebt: number;
  diffDebt: number;
}

export interface TopDebtClassRow {
  classCode: string;
  dbOpen: number;
  wbOpen: number;
  dbDebt: number;
  wbDebt: number;
  diffDebt: number;
}

export interface ReconciliationOptions {
  classCodes?: string[];
  month?: string;
}

export interface ReconciliationReport {
  pairCount: number;
  totals: {
    workbook: BucketAggregate;
    db: BucketAggregate;
    diffCount: number;
    diffBilled: number;
    diffPaid: number;
    diffDebt: number;
  };
  byMonth: MonthReconciliationRow[];
  mismatches: ClassMonthMismatch[];
  topDebtClasses: TopDebtClassRow[];
  duplicateDbKeys: string[];
}

function emptyBucket(): BucketAggregate {
  return { count: 0, billed: 0, paid: 0, debt: 0, openCount: 0 };
}

function addToBucket(
  map: Map<string, BucketAggregate>,
  key: string,
  billed: number,
  paid: number,
  debt: number
) {
  const cur = map.get(key) ?? emptyBucket();
  cur.count += 1;
  cur.billed += billed;
  cur.paid += paid;
  cur.debt += debt;
  if (debt > 0) cur.openCount += 1;
  map.set(key, cur);
}

export function normalizeClassCode(raw: string): string {
  const trimmed = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (!trimmed) return '';
  return trimmed.split(/[\s\-–—]+/)[0] ?? trimmed;
}

export function normalizeBillingPeriod(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return `${trimmed}-01`;
  }
  return trimmed.slice(0, 10);
}

export function reconcileTongHopInvoices(
  wbInvoices: ReconcileInvoiceRow[],
  dbInvoices: ReconcileInvoiceRow[],
  options: ReconciliationOptions = {}
): ReconciliationReport {
  const classFilter =
    options.classCodes && options.classCodes.length > 0
      ? new Set(options.classCodes.map(normalizeClassCode).filter(Boolean))
      : null;
  const monthFilter = options.month ? normalizeBillingPeriod(options.month) : null;

  const matchesFilter = (row: ReconcileInvoiceRow): boolean => {
    if (row.status === 'cancelled') return false;
    const cc = normalizeClassCode(row.classCode);
    const bp = normalizeBillingPeriod(row.billingPeriod);
    if (classFilter && !classFilter.has(cc)) return false;
    if (monthFilter && bp !== monthFilter) return false;
    return true;
  };

  const wbByClassMonth = new Map<string, BucketAggregate>();
  const wbByClass = new Map<string, BucketAggregate>();
  const wbByMonth = new Map<string, BucketAggregate>();
  const wbTotal = emptyBucket();

  for (const row of wbInvoices) {
    if (!matchesFilter(row)) continue;
    const cc = normalizeClassCode(row.classCode);
    const bp = normalizeBillingPeriod(row.billingPeriod);
    const billed = Number(row.totalAmount || 0);
    const paid = Number(row.paidAmount || 0);
    const debt = billed - paid;

    wbTotal.count += 1;
    wbTotal.billed += billed;
    wbTotal.paid += paid;
    wbTotal.debt += debt;
    if (debt > 0) wbTotal.openCount += 1;

    addToBucket(wbByClassMonth, `${cc}|${bp}`, billed, paid, debt);
    addToBucket(wbByClass, cc, billed, paid, debt);
    addToBucket(wbByMonth, bp, billed, paid, debt);
  }

  const dbByClassMonth = new Map<string, BucketAggregate>();
  const dbByClass = new Map<string, BucketAggregate>();
  const dbByMonth = new Map<string, BucketAggregate>();
  const dbTotal = emptyBucket();
  const seenDbKeys = new Map<string, number>();

  for (const row of dbInvoices) {
    if (!matchesFilter(row)) continue;
    const cc = normalizeClassCode(row.classCode);
    const bp = normalizeBillingPeriod(row.billingPeriod);
    const billed = Number(row.totalAmount || 0);
    const paid = Number(row.paidAmount || 0);
    const debt = billed - paid;

    dbTotal.count += 1;
    dbTotal.billed += billed;
    dbTotal.paid += paid;
    dbTotal.debt += debt;
    if (debt > 0) dbTotal.openCount += 1;

    addToBucket(dbByClassMonth, `${cc}|${bp}`, billed, paid, debt);
    addToBucket(dbByClass, cc, billed, paid, debt);
    addToBucket(dbByMonth, bp, billed, paid, debt);

    if (row.studentKey) {
      const uniqueKey = `${row.studentKey}|${cc}|${bp}`;
      seenDbKeys.set(uniqueKey, (seenDbKeys.get(uniqueKey) ?? 0) + 1);
    }
  }

  const allPairs = [...new Set([...wbByClassMonth.keys(), ...dbByClassMonth.keys()])].sort();
  const mismatches: ClassMonthMismatch[] = [];

  for (const key of allPairs) {
    const [classCode = '', billingPeriod = ''] = key.split('|');
    const w = wbByClassMonth.get(key) ?? emptyBucket();
    const d = dbByClassMonth.get(key) ?? emptyBucket();

    if (w.count !== d.count || w.billed !== d.billed || w.paid !== d.paid || w.debt !== d.debt) {
      mismatches.push({
        classCode,
        billingPeriod,
        wbCount: w.count,
        dbCount: d.count,
        wbBilled: w.billed,
        dbBilled: d.billed,
        wbPaid: w.paid,
        dbPaid: d.paid,
        wbDebt: w.debt,
        dbDebt: d.debt,
        diffDebt: d.debt - w.debt,
      });
    }
  }

  const months = [...new Set([...wbByMonth.keys(), ...dbByMonth.keys()])].sort();
  const byMonth: MonthReconciliationRow[] = months.map((billingPeriod) => {
    const w = wbByMonth.get(billingPeriod) ?? emptyBucket();
    const d = dbByMonth.get(billingPeriod) ?? emptyBucket();
    return {
      billingPeriod,
      wbCount: w.count,
      dbCount: d.count,
      wbBilled: w.billed,
      dbBilled: d.billed,
      wbPaid: w.paid,
      dbPaid: d.paid,
      wbOpen: w.openCount,
      dbOpen: d.openCount,
      wbDebt: w.debt,
      dbDebt: d.debt,
      diffDebt: d.debt - w.debt,
    };
  });

  const topDebtClasses: TopDebtClassRow[] = [...dbByClass.entries()]
    .filter(([, d]) => d.debt > 0)
    .sort((a, b) => b[1].debt - a[1].debt)
    .slice(0, 15)
    .map(([classCode, d]) => {
      const w = wbByClass.get(classCode) ?? emptyBucket();
      return {
        classCode,
        dbOpen: d.openCount,
        wbOpen: w.openCount,
        dbDebt: d.debt,
        wbDebt: w.debt,
        diffDebt: d.debt - w.debt,
      };
    });

  const duplicateDbKeys = [...seenDbKeys.entries()]
    .filter(([, count]) => count > 1)
    .map(([key]) => key);

  return {
    pairCount: allPairs.length,
    totals: {
      workbook: wbTotal,
      db: dbTotal,
      diffCount: dbTotal.count - wbTotal.count,
      diffBilled: dbTotal.billed - wbTotal.billed,
      diffPaid: dbTotal.paid - wbTotal.paid,
      diffDebt: dbTotal.debt - wbTotal.debt,
    },
    byMonth,
    mismatches,
    topDebtClasses,
    duplicateDbKeys,
  };
}
