/// Reports Screen - real role-scoped analytics with fl_chart + personal QR
library;

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../shared/providers/auth_provider.dart';
import '../finance/finance_screen.dart';
import 'reports_provider.dart';

enum ReportType { attendance, grades, personalQR }

final selectedReportTypeProvider = StateProvider<ReportType>((ref) => ReportType.attendance);

class ReportsScreen extends ConsumerWidget {
  const ReportsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reportType = ref.watch(selectedReportTypeProvider);
    final profile = ref.watch(authNotifierProvider).value;
    final role = profile?.role ?? UserRole.student;
    if (role == UserRole.tutor) {
      return Scaffold(
        backgroundColor: context.scaffoldBg,
        appBar: AppBar(title: const Text('Báo cáo & Thống kê')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.menu_book_rounded, size: 60, color: AppColors.primary),
                const SizedBox(height: 14),
                const Text(
                  'Báo cáo học kèm',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  'Vui lòng mở mục Học kèm để theo dõi danh sách học sinh và buổi dạy của bạn.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: context.textSecondary),
                ),
                const SizedBox(height: 18),
                ElevatedButton(
                  onPressed: () => context.push('/tutoring'),
                  child: const Text('Mở mục Học kèm'),
                ),
              ],
            ),
          ),
        ),
      );
    }
    final isStudent = role == UserRole.student;
    final isParent = role == UserRole.parent;
    final isStaffOrTeacher = !isStudent && !isParent;

    final effectiveType = (!isStudent && reportType == ReportType.personalQR)
        ? ReportType.attendance
        : reportType;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Báo cáo & Thống kê'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Tải lại',
            onPressed: () {
              ref.invalidate(staffWeeklyAttendanceProvider);
              ref.invalidate(staffAttendanceSummaryProvider);
              ref.invalidate(reportClassesProvider);
              if (profile != null) {
                ref.invalidate(studentAttendanceSummaryProvider(profile.id));
                ref.invalidate(studentWeeklyTrendProvider(profile.id));
                ref.invalidate(studentGradeDistributionProvider(profile.id));
              }
            },
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SegmentedButton<ReportType>(
                segments: [
                  const ButtonSegment(
                    value: ReportType.attendance,
                    icon: Icon(Icons.calendar_today),
                    label: Text('Điểm danh'),
                  ),
                  const ButtonSegment(
                    value: ReportType.grades,
                    icon: Icon(Icons.grade),
                    label: Text('Điểm số'),
                  ),
                  if (isStudent)
                    const ButtonSegment(
                      value: ReportType.personalQR,
                      icon: Icon(Icons.qr_code),
                      label: Text('Mã QR'),
                    ),
                ],
                selected: {effectiveType},
                onSelectionChanged: (selected) {
                  ref.read(selectedReportTypeProvider.notifier).state = selected.first;
                },
              ),
            ),
          ),
          if (isParent) const _ParentReportChildSelector(),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: isStaffOrTeacher
                  ? _StaffReportBody(type: effectiveType)
                  : _PersonalReportBody(type: effectiveType, isParent: isParent),
            ),
          ),
        ],
      ),
    );
  }
}

class _ParentReportChildSelector extends ConsumerWidget {
  const _ParentReportChildSelector();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final children = ref.watch(parentChildrenProvider).value ?? const [];
    final selectedId = ref.watch(selectedChildIdProvider);
    if (children.length <= 1) return const SizedBox.shrink();

    final activeId = children.any((c) => c.studentId == selectedId)
        ? selectedId!
        : children.first.studentId;

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Row(
        children: children.map((child) {
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(child.fullName),
              selected: child.studentId == activeId,
              onSelected: (_) => ref.read(selectedChildIdProvider.notifier).state = child.studentId,
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _PersonalReportBody extends ConsumerWidget {
  final ReportType type;
  final bool isParent;

  const _PersonalReportBody({required this.type, required this.isParent});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    String studentId = profile?.id ?? '';

    if (isParent) {
      final children = ref.watch(parentChildrenProvider).value ?? const [];
      if (children.isEmpty) {
        return const Center(
          child: Padding(
            padding: EdgeInsets.all(32),
            child: Text('Chưa có học sinh nào được liên kết.'),
          ),
        );
      }
      final selectedId = ref.watch(selectedChildIdProvider);
      studentId = children.any((c) => c.studentId == selectedId)
          ? selectedId!
          : children.first.studentId;
    }

    switch (type) {
      case ReportType.attendance:
        return _AttendanceReport(
          summaryAsync: ref.watch(studentAttendanceSummaryProvider(studentId)),
          trendAsync: ref.watch(studentWeeklyTrendProvider(studentId)),
          trendTitle: 'Tỷ lệ chuyên cần theo thứ (%)',
        );
      case ReportType.grades:
        return _StudentGradesReport(studentId: studentId);
      case ReportType.personalQR:
        return _PersonalQRView(studentId: studentId);
    }
  }
}

class _StaffReportBody extends ConsumerWidget {
  final ReportType type;

  const _StaffReportBody({required this.type});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (type == ReportType.attendance) {
      return _AttendanceReport(
        summaryAsync: ref.watch(staffAttendanceSummaryProvider),
        trendAsync: ref.watch(staffWeeklyAttendanceProvider),
        trendTitle: 'Chuyên cần trung tâm theo tuần (%)',
      );
    }

    final classesAsync = ref.watch(reportClassesProvider);
    final selectedClassId = ref.watch(selectedReportClassIdProvider);

    return classesAsync.when(
      data: (classes) {
        if (classes.isEmpty) {
          return const Center(child: Text('Chưa có lớp học nào để thống kê'));
        }
        final activeClassId = classes.any((c) => c.id == selectedClassId)
            ? selectedClassId!
            : classes.first.id;
        final reportAsync = ref.watch(staffClassGradeReportProvider(activeClassId));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            DropdownButtonFormField<String>(
              initialValue: activeClassId,
              isExpanded: true,
              decoration: InputDecoration(
                labelText: 'Chọn lớp học',
                filled: true,
                fillColor: context.surfaceCard,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
              items: classes
                  .map(
                    (c) => DropdownMenuItem<String>(
                      value: c.id,
                      child: Text(c.name, overflow: TextOverflow.ellipsis),
                    ),
                  )
                  .toList(),
              onChanged: (v) {
                if (v != null) ref.read(selectedReportClassIdProvider.notifier).state = v;
              },
            ),
            const SizedBox(height: 16),
            reportAsync.when(
              data: (data) {
                final avg = (data['averageGrade'] ?? data['averageScore'] ?? data['average'] ?? data['mean'] ?? 0) as num;
                final total = (data['totalEntries'] ?? data['totalGrades'] ?? data['total'] ?? data['count'] ?? 0) as num;
                final highest = data['highestGrade'] as num?;
                final lowest = data['lowestGrade'] as num?;
                return Column(
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: _SummaryCard(
                            title: 'Điểm TB lớp',
                            value: avg.toStringAsFixed(1),
                            color: AppColors.primary,
                            icon: Icons.grade,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: _SummaryCard(
                            title: 'Số đầu điểm',
                            value: '${total.toInt()}',
                            color: AppColors.info,
                            icon: Icons.format_list_numbered,
                          ),
                        ),
                      ],
                    ),
                    if (highest != null || lowest != null) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          if (highest != null)
                            Expanded(
                              child: _SummaryCard(
                                title: 'Cao nhất',
                                value: highest.toStringAsFixed(1),
                                color: AppColors.success,
                                icon: Icons.arrow_upward,
                              ),
                            ),
                          if (highest != null && lowest != null) const SizedBox(width: 12),
                          if (lowest != null)
                            Expanded(
                              child: _SummaryCard(
                                title: 'Thấp nhất',
                                value: lowest.toStringAsFixed(1),
                                color: AppColors.warning,
                                icon: Icons.arrow_downward,
                              ),
                            ),
                        ],
                      ),
                    ],
                  ],
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Text('Lỗi tải thống kê điểm lớp: $e', style: const TextStyle(color: AppColors.error)),
            ),
          ],
        );
      },
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Text('Lỗi tải danh sách lớp: $e'),
    );
  }
}

class _AttendanceReport extends StatelessWidget {
  final AsyncValue<Map<String, int>> summaryAsync;
  final AsyncValue<List<WeeklyAttendancePoint>> trendAsync;
  final String trendTitle;

  const _AttendanceReport({
    required this.summaryAsync,
    required this.trendAsync,
    required this.trendTitle,
  });

  @override
  Widget build(BuildContext context) {
    return summaryAsync.when(
      data: (summary) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: _SummaryCard(
                  title: 'Có mặt',
                  value: '${summary['present'] ?? 0}',
                  color: AppColors.success,
                  icon: Icons.check_circle,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _SummaryCard(
                  title: 'Vắng',
                  value: '${summary['absent'] ?? 0}',
                  color: AppColors.error,
                  icon: Icons.cancel,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: _SummaryCard(
                  title: 'Đi trễ',
                  value: '${summary['late'] ?? 0}',
                  color: AppColors.warning,
                  icon: Icons.schedule,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _SummaryCard(
                  title: 'Có phép',
                  value: '${summary['excused'] ?? 0}',
                  color: AppColors.info,
                  icon: Icons.verified_user,
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          Text(
            'Phân bố trạng thái',
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: context.textPrimary),
          ),
          const SizedBox(height: 16),
          SizedBox(height: 200, child: _AttendancePieChart(summary: summary)),
          const SizedBox(height: 24),
          Text(
            trendTitle,
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: context.textPrimary),
          ),
          const SizedBox(height: 16),
          trendAsync.when(
            data: (trend) => trend.isEmpty
                ? const Center(child: Text('Chưa có dữ liệu biểu đồ tuần'))
                : SizedBox(height: 200, child: _WeeklyBarChart(trend: trend)),
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Text('Lỗi tải biểu đồ tuần: $e'),
          ),
        ],
      ),
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Text('Lỗi tải thống kê điểm danh: $e', style: const TextStyle(color: AppColors.error)),
    );
  }
}

class _StudentGradesReport extends ConsumerWidget {
  final String studentId;
  const _StudentGradesReport({required this.studentId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final distributionAsync = ref.watch(studentGradeDistributionProvider(studentId));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Diễn biến điểm số gần đây',
          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: context.textPrimary),
        ),
        const SizedBox(height: 16),
        distributionAsync.when(
          data: (scores) => scores.isEmpty
              ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('Chưa có dữ liệu điểm số')))
              : SizedBox(height: 250, child: _GradeDistributionChart(scores: scores)),
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => Text('Lỗi tải điểm số: $e'),
        ),
      ],
    );
  }
}

class _PersonalQRView extends StatelessWidget {
  final String studentId;
  const _PersonalQRView({required this.studentId});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        const SizedBox(height: 20),
        Text(
          'Mã QR của tôi',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: context.textPrimary),
        ),
        const SizedBox(height: 8),
        Text(
          'Sử dụng mã này để điểm danh nhanh',
          style: TextStyle(color: context.textSecondary),
        ),
        const SizedBox(height: 36),
        Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(24),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withAlpha(20),
                blurRadius: 20,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: QrImageView(data: studentId, version: QrVersions.auto, size: 240.0, gapless: false),
        ),
        const SizedBox(height: 24),
        Text(
          'ID: $studentId',
          style: const TextStyle(color: AppColors.textMuted, fontSize: 12, fontFamily: 'monospace'),
        ),
      ],
    );
  }
}

class _SummaryCard extends StatelessWidget {
  final String title;
  final String value;
  final Color color;
  final IconData icon;

  const _SummaryCard({
    required this.title,
    required this.value,
    required this.color,
    required this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      color: context.surfaceCard,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 20),
            const SizedBox(height: 8),
            Text(value, style: TextStyle(fontSize: 26, fontWeight: FontWeight.bold, color: color)),
            Text(title, style: TextStyle(fontSize: 12, color: context.textSecondary)),
          ],
        ),
      ),
    );
  }
}

class _AttendancePieChart extends StatelessWidget {
  final Map<String, int> summary;
  const _AttendancePieChart({required this.summary});

  @override
  Widget build(BuildContext context) {
    final present = summary['present'] ?? 0;
    final absent = summary['absent'] ?? 0;
    final late = summary['late'] ?? 0;
    final excused = summary['excused'] ?? 0;
    final total = present + absent + late + excused;

    if (total == 0) return const Center(child: Text('Chưa có dữ liệu'));

    return PieChart(
      PieChartData(
        sectionsSpace: 2,
        centerSpaceRadius: 40,
        sections: [
          if (present > 0)
            PieChartSectionData(
              value: present.toDouble(),
              title: '${((present / total) * 100).toStringAsFixed(0)}%',
              color: AppColors.present,
              radius: 50,
              titleStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          if (absent > 0)
            PieChartSectionData(
              value: absent.toDouble(),
              title: '${((absent / total) * 100).toStringAsFixed(0)}%',
              color: AppColors.absent,
              radius: 50,
              titleStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          if (late > 0)
            PieChartSectionData(
              value: late.toDouble(),
              title: '${((late / total) * 100).toStringAsFixed(0)}%',
              color: AppColors.late,
              radius: 50,
              titleStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
          if (excused > 0)
            PieChartSectionData(
              value: excused.toDouble(),
              title: '${((excused / total) * 100).toStringAsFixed(0)}%',
              color: AppColors.info,
              radius: 50,
              titleStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
            ),
        ],
      ),
    );
  }
}

class _WeeklyBarChart extends StatelessWidget {
  final List<WeeklyAttendancePoint> trend;
  const _WeeklyBarChart({required this.trend});

  @override
  Widget build(BuildContext context) {
    return BarChart(
      BarChartData(
        alignment: BarChartAlignment.spaceAround,
        maxY: 100,
        barTouchData: BarTouchData(enabled: true),
        titlesData: FlTitlesData(
          show: true,
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              getTitlesWidget: (value, meta) {
                final idx = value.toInt();
                if (idx < 0 || idx >= trend.length) return const SizedBox.shrink();
                return Text(trend[idx].dayLabel, style: const TextStyle(fontSize: 10));
              },
            ),
          ),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 32,
              interval: 25,
              getTitlesWidget: (value, meta) => Text('${value.toInt()}%', style: const TextStyle(fontSize: 10)),
            ),
          ),
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
        ),
        borderData: FlBorderData(show: false),
        barGroups: List.generate(
          trend.length,
          (i) => BarChartGroupData(
            x: i,
            barRods: [
              BarChartRodData(
                toY: trend[i].value.clamp(0, 100),
                color: AppColors.primary,
                width: 20,
                borderRadius: BorderRadius.circular(4),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _GradeDistributionChart extends StatelessWidget {
  final List<double> scores;
  const _GradeDistributionChart({required this.scores});

  @override
  Widget build(BuildContext context) {
    return LineChart(
      LineChartData(
        gridData: const FlGridData(show: true, drawVerticalLine: false),
        titlesData: FlTitlesData(
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              getTitlesWidget: (value, meta) {
                final idx = value.toInt();
                if (idx < 0 || idx >= scores.length) return const SizedBox.shrink();
                return Text('#${idx + 1}', style: const TextStyle(fontSize: 10));
              },
            ),
          ),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 30,
              getTitlesWidget: (value, meta) => Text('${value.toInt()}', style: const TextStyle(fontSize: 10)),
            ),
          ),
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
        ),
        borderData: FlBorderData(show: false),
        minY: 0,
        maxY: 10,
        lineBarsData: [
          LineChartBarData(
            spots: List.generate(scores.length, (i) => FlSpot(i.toDouble(), scores[i])),
            isCurved: true,
            color: AppColors.primary,
            barWidth: 3,
            isStrokeCapRound: true,
            dotData: const FlDotData(show: true),
            belowBarData: BarAreaData(show: true, color: AppColors.primary.withAlpha(30)),
          ),
        ],
      ),
    );
  }
}
