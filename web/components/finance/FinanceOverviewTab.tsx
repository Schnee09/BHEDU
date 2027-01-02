'use client';

import { Card } from '@/components/ui/Card';
import FinanceWorkQueue from '@/components/finance/FinanceWorkQueue';
import type { OverviewStats } from '@/components/finance/types';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface FinanceOverviewTabProps {
  academicYearId: string;
  stats: OverviewStats;
  loading?: boolean;
  mounted: boolean;
  onOpenReconciliation: () => void;
  onOpenPayments: () => void;
  onOpenOverdueInvoices: () => void;
}

const CHART_COLORS = ['#10b981', '#ef4444'];

export default function FinanceOverviewTab({
  academicYearId,
  stats,
  loading = false,
  mounted,
  onOpenReconciliation,
  onOpenPayments,
  onOpenOverdueInvoices,
}: FinanceOverviewTabProps) {
  const chartData = [
    { name: 'Đã đóng', value: stats.totalPaid },
    { name: 'Nợ đọng', value: stats.totalDebt },
  ];

  return (
    <div className="space-y-6 sm:space-y-10 animate-fadeIn">
      <FinanceWorkQueue
        academicYearId={academicYearId}
        onOpenReconciliation={onOpenReconciliation}
        onOpenPayments={onOpenPayments}
        onOpenInvoices={onOpenOverdueInvoices}
      />

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-5">
        <Card className="glass-crystal rounded-3xl p-5 border-l-4 border-l-blue-500 min-w-0">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-1">
            Tổng phát hành
          </p>
          {loading ? (
            <div className="h-8 w-36 rounded-lg bg-stone-200 dark:bg-stone-800 animate-pulse my-0.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums whitespace-nowrap text-stone-900 dark:text-white">
              {stats.totalInvoiced.toLocaleString('vi-VN')} đ
            </p>
          )}
          <p className="text-xs text-stone-400 mt-2 font-medium">Phiếu báo đã tạo trong năm học</p>
        </Card>

        <Card className="glass-crystal rounded-3xl p-5 border-l-4 border-l-green-500 min-w-0">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-1">
            Tổng thu thực tế
          </p>
          {loading ? (
            <div className="h-8 w-36 rounded-lg bg-stone-200 dark:bg-stone-800 animate-pulse my-0.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums whitespace-nowrap text-green-600 dark:text-green-400">
              {stats.totalPaid.toLocaleString('vi-VN')} đ
            </p>
          )}
          <p className="text-xs text-stone-400 mt-2 font-medium">Doanh thu thực tế đã hoàn thành</p>
        </Card>

        <Card className="glass-crystal rounded-3xl p-5 border-l-4 border-l-red-500 min-w-0">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-1">
            Công nợ (Còn nợ)
          </p>
          {loading ? (
            <div className="h-8 w-32 rounded-lg bg-stone-200 dark:bg-stone-800 animate-pulse my-0.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums whitespace-nowrap text-red-600 dark:text-red-400">
              {stats.totalDebt.toLocaleString('vi-VN')} đ
            </p>
          )}
          <p className="text-xs text-stone-400 mt-2 font-medium">
            Số tiền học sinh còn nợ trung tâm
          </p>
        </Card>

        <Card className="glass-crystal rounded-3xl p-5 border-l-4 border-l-amber-500 min-w-0">
          <p className="text-[10px] font-bold text-stone-500 uppercase tracking-widest mb-1">
            Tỷ lệ thanh toán
          </p>
          {loading ? (
            <div className="h-8 w-20 rounded-lg bg-stone-200 dark:bg-stone-800 animate-pulse my-0.5" />
          ) : (
            <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums whitespace-nowrap text-amber-600 dark:text-amber-400">
              {stats.paymentRate}%
            </p>
          )}
          <div className="w-full bg-stone-200 dark:bg-stone-800 h-1.5 rounded-full mt-3 overflow-hidden">
            <div
              className="bg-amber-500 h-full rounded-full transition-all"
              style={{ width: `${loading ? 0 : stats.paymentRate}%` }}
            />
          </div>
        </Card>
      </div>

      {/* Charts & Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <Card className="glass-crystal rounded-3xl p-6 lg:col-span-2 space-y-6">
          <h3 className="text-lg font-bold tracking-tight">Doanh thu vs Công nợ</h3>
          <div className="h-64 w-full min-w-0">
            {mounted && (
              <ResponsiveContainer
                width="100%"
                height={256}
                minWidth={0}
                minHeight={256}
                initialDimension={{ width: 500, height: 256 }}
              >
                <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                  <XAxis dataKey="name" stroke="#888888" />
                  <YAxis stroke="#888888" tickFormatter={(v) => `₫${(v / 1000000).toFixed(1)}M`} />
                  <Tooltip
                    formatter={(v: unknown) => [
                      `₫${Number(v || 0).toLocaleString('vi-VN')}`,
                      'Số tiền',
                    ]}
                  />
                  <Bar dataKey="value" radius={[10, 10, 0, 0]}>
                    {chartData.map((entry, index) => (
                      <Cell
                        key={`cell-${entry.name}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="glass-crystal rounded-3xl p-6 space-y-6 flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-bold tracking-tight mb-4">Trạng thái Phiếu báo</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-2xl bg-stone-50 dark:bg-stone-900/40">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-green-500" />
                  <span className="text-sm font-medium">Đã thanh toán</span>
                </div>
                <span className="text-sm font-bold">{loading ? '—' : stats.paidInvoicesCount}</span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-2xl bg-stone-50 dark:bg-stone-900/40">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-yellow-500" />
                  <span className="text-sm font-medium">Chờ thanh toán</span>
                </div>
                <span className="text-sm font-bold">
                  {loading ? '—' : stats.pendingInvoicesCount}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 rounded-2xl bg-stone-50 dark:bg-stone-900/40">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full bg-red-500" />
                  <span className="text-sm font-medium">Quá hạn</span>
                </div>
                <span className="text-sm font-bold">
                  {loading ? '—' : stats.overdueInvoicesCount}
                </span>
              </div>
            </div>
          </div>
          <div className="pt-6 border-t border-stone-100 dark:border-white/5 flex items-center justify-between text-xs text-stone-500">
            <span>Tổng phiếu báo hiệu lực (trừ đã hủy):</span>
            <span className="font-bold text-stone-800 dark:text-white">
              {loading ? '—' : stats.totalInvoicesCount}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
