import { calculateConductFromCounts } from '@/lib/attendance/rate';

export interface SlipAttendanceRow {
  status: string;
}

export interface SlipGradeRow {
  score: number | string | null;
  points_earned?: number | string | null;
}

export interface SlipInvoiceRow {
  status: string;
  total_amount: number | string | null;
  paid_amount: number | string | null;
}

export interface MonthlySlipSummary {
  attendance: {
    total: number;
    present: number;
    late: number;
    excused: number;
    absent: number;
    rate: number | null;
    score: number | null;
    standingLabel: string;
  };
  grades: {
    count: number;
    average: number | null;
  };
  finance: {
    totalInvoiced: number;
    totalPaid: number;
    totalDebt: number;
    unpaidCount: number;
  } | null;
}

export function summarizeMonthlySlip({
  attendance,
  grades,
  invoices,
  canViewFinance,
}: {
  attendance: SlipAttendanceRow[];
  grades: SlipGradeRow[];
  invoices: SlipInvoiceRow[];
  canViewFinance: boolean;
}): MonthlySlipSummary {
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;

  for (const row of attendance) {
    const s = (row.status || '').toLowerCase();
    if (s === 'present') present += 1;
    else if (s === 'late') late += 1;
    else if (s === 'excused') excused += 1;
    else if (s === 'absent') absent += 1;
  }

  const total = present + late + excused + absent;
  const conduct = calculateConductFromCounts({ present, late, excused, absent });

  const numericScores: number[] = [];
  for (const g of grades) {
    const val = g.score ?? g.points_earned;
    if (val !== null && val !== undefined && val !== '') {
      const n = Number(val);
      if (Number.isFinite(n)) numericScores.push(n);
    }
  }
  const average =
    numericScores.length > 0
      ? Math.round((numericScores.reduce((a, b) => a + b, 0) / numericScores.length) * 10) / 10
      : null;

  let finance: MonthlySlipSummary['finance'] = null;
  if (canViewFinance) {
    const activeInvoices = invoices.filter(
      (inv) => inv.status !== 'cancelled' && inv.status !== 'draft' && inv.status !== 'refunded'
    );
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalDebt = 0;
    let unpaidCount = 0;

    for (const inv of activeInvoices) {
      const invTotal = Number(inv.total_amount || 0);
      const invPaid = Number(inv.paid_amount || 0);
      const debt = Math.max(0, invTotal - invPaid);
      totalInvoiced += invTotal;
      totalPaid += invPaid;
      totalDebt += debt;
      if (inv.status !== 'paid' && debt > 0) unpaidCount += 1;
    }

    finance = { totalInvoiced, totalPaid, totalDebt, unpaidCount };
  }

  return {
    attendance: {
      total,
      present,
      late,
      excused,
      absent,
      rate: conduct.rate,
      score: conduct.score,
      standingLabel: conduct.labelVi,
    },
    grades: { count: numericScores.length, average },
    finance,
  };
}

export function buildMonthlySlipZaloText({
  studentName,
  studentCode,
  month,
  classNames,
  summary,
}: {
  studentName: string;
  studentCode?: string | null;
  month: string;
  classNames: string[];
  summary: MonthlySlipSummary;
}): string {
  const [y, m] = month.split('-');
  const monthLabel = y && m ? `${m}/${y}` : month;

  const lines: string[] = [
    `[TRUNG TÂM GIÁO DỤC BÙI HOÀNG - PHIẾU LIÊN LẠC THÁNG ${monthLabel}]`,
    `Kính gửi Quý Phụ huynh học sinh ${studentName}${studentCode ? ` (${studentCode})` : ''},`,
  ];

  if (classNames.length > 0) {
    lines.push(`- Lớp đang học: ${classNames.join(', ')}`);
  }

  if (summary.attendance.total > 0 && summary.attendance.rate !== null) {
    const scorePart =
      summary.attendance.score !== null
        ? ` • Điểm chuyên cần: ${summary.attendance.score}/10 (${summary.attendance.standingLabel})`
        : '';
    lines.push(
      `- Chuyên cần tháng ${monthLabel}: Có mặt ${summary.attendance.present}/${summary.attendance.total} buổi (Đi muộn: ${summary.attendance.late}, Có phép: ${summary.attendance.excused}, Vắng: ${summary.attendance.absent} • Tỷ lệ: ${summary.attendance.rate}%${scorePart}).`
    );
  } else {
    lines.push(`- Chuyên cần tháng ${monthLabel}: Chưa có dữ liệu điểm danh.`);
  }

  if (summary.grades.count > 0 && summary.grades.average !== null) {
    lines.push(
      `- Kết quả học tập: ${summary.grades.count} đầu điểm trong tháng, điểm trung bình ${summary.grades.average}.`
    );
  } else {
    lines.push(`- Kết quả học tập: Chưa có đầu điểm kiểm tra mới trong tháng ${monthLabel}.`);
  }

  if (summary.finance) {
    if (summary.finance.totalDebt > 0) {
      lines.push(
        `- Học phí tháng ${monthLabel}: Đã đóng ${summary.finance.totalPaid.toLocaleString('vi-VN')} đ • Còn cần đóng ${summary.finance.totalDebt.toLocaleString('vi-VN')} đ (${summary.finance.unpaidCount} hóa đơn).`
      );
    } else if (summary.finance.totalInvoiced > 0) {
      lines.push(`- Học phí tháng ${monthLabel}: Đã hoàn thành đầy đủ. Xin cảm ơn Quý Phụ huynh!`);
    }
  }

  lines.push('Trân trọng cảm ơn Quý Phụ huynh đã đồng hành cùng Trung tâm!');
  return lines.join('\n');
}
