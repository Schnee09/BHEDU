/// Attendance Reports Screen — Real data from /api/reports/attendance
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/constants/app_constants.dart';
import '../../core/utils/attendance_score.dart';
import '../../data/models/class_model.dart';
import '../../data/repositories/attendance_repository.dart';
import '../../data/repositories/classes_repository.dart';
import '../../shared/providers/auth_provider.dart';

class AttendanceReportsScreen extends ConsumerStatefulWidget {
  const AttendanceReportsScreen({super.key});

  @override
  ConsumerState<AttendanceReportsScreen> createState() =>
      _AttendanceReportsScreenState();
}

class _AttendanceReportsScreenState
    extends ConsumerState<AttendanceReportsScreen> {
  int _rangeDays = 30;
  String? _selectedClassId;
  List<ClassModel> _classes = [];
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _aggregates = const {};

  bool get _isManagement {
    final role = ref.read(authNotifierProvider).value?.role;
    return role == UserRole.superAdmin ||
        role == UserRole.owner ||
        role == UserRole.admin ||
        role == UserRole.staff;
  }

  @override
  void initState() {
    super.initState();
    _initAndLoad();
  }

  Future<void> _initAndLoad() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final classes = await ClassesRepository().getClasses();
      if (!mounted) return;
      String? classId = _selectedClassId;
      if (!_isManagement && (classId == null || classId.isEmpty) && classes.isNotEmpty) {
        classId = classes.first.id;
      }
      setState(() {
        _classes = classes;
        _selectedClassId = classId;
      });
      await _loadReport();
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Không thể tải danh sách lớp: $e';
          _loading = false;
        });
      }
    }
  }

  Future<void> _loadReport() async {
    if (!_isManagement && (_selectedClassId == null || _selectedClassId!.isEmpty)) {
      setState(() {
        _aggregates = const {};
        _loading = false;
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final now = DateTime.now();
      final from = now.subtract(Duration(days: _rangeDays));
      final fmt = DateFormat('yyyy-MM-dd');
      final res = await AttendanceRepository().getAttendanceReport(
        classId: _selectedClassId,
        dateFrom: fmt.format(from),
        dateTo: fmt.format(now),
      );
      if (!mounted) return;
      setState(() {
        _aggregates = (res['aggregates'] as Map<String, dynamic>?) ?? const {};
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Không thể tải báo cáo chuyên cần: $e';
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isMgmt = _isManagement;
    final present = (_aggregates['present'] as num?)?.toInt() ?? 0;
    final late = (_aggregates['late'] as num?)?.toInt() ?? 0;
    final excused = (_aggregates['excused'] as num?)?.toInt() ?? 0;
    final absent = (_aggregates['absent'] as num?)?.toInt() ?? 0;
    final total = (_aggregates['total'] as num?)?.toInt() ?? (present + late + excused + absent);

    final conduct = calculateConductFromCounts(
      present: present,
      late: late,
      excused: excused,
      absent: absent,
    );

    final byClass = (_aggregates['by_class'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final atRisk = (_aggregates['at_risk_students'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Báo cáo chuyên cần'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Làm mới',
            onPressed: _loadReport,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadReport,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Timeframe chips
            Wrap(
              spacing: 8,
              children: [
                for (final days in const [7, 30, 90])
                  ChoiceChip(
                    label: Text('$days ngày'),
                    selected: _rangeDays == days,
                    onSelected: (_) {
                      setState(() => _rangeDays = days);
                      _loadReport();
                    },
                  ),
              ],
            ),
            const SizedBox(height: 12),

            if (_classes.isNotEmpty)
              DropdownButtonFormField<String?>(
                initialValue: _selectedClassId,
                isExpanded: true,
                decoration: const InputDecoration(
                  labelText: 'Phạm vi lớp học',
                  isDense: true,
                ),
                items: [
                  if (isMgmt)
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Toàn trung tâm'),
                    ),
                  ..._classes.map(
                    (c) => DropdownMenuItem<String?>(
                      value: c.id,
                      child: Text(c.name, overflow: TextOverflow.ellipsis),
                    ),
                  ),
                ],
                onChanged: (val) {
                  setState(() => _selectedClassId = val);
                  _loadReport();
                },
              ),
            const SizedBox(height: 16),

            if (_loading)
              const Padding(
                padding: EdgeInsets.all(40),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_error != null)
              Card(
                color: AppColors.error.withValues(alpha: 0.1),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(_error!, style: const TextStyle(color: AppColors.error)),
                ),
              )
            else if (total == 0)
              const Padding(
                padding: EdgeInsets.all(40),
                child: Center(
                  child: Text(
                    'Chưa có dữ liệu điểm danh trong khoảng thời gian đã chọn.',
                    textAlign: TextAlign.center,
                  ),
                ),
              )
            else ...[
              // Overall Conduct Score Banner
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      conduct.score! >= 8.0
                          ? AppColors.success
                          : conduct.score! >= 6.5
                              ? AppColors.warning
                              : AppColors.error,
                      AppColors.primaryDark,
                    ],
                  ),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  children: [
                    Text(
                      '${conduct.score!.toStringAsFixed(1)} / 10',
                      style: const TextStyle(
                        fontSize: 34,
                        fontWeight: FontWeight.w900,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Điểm chuyên cần trung bình • ${conduct.rate}% • ${conduct.labelVi} ($total lượt)',
                      style: const TextStyle(color: Colors.white70, fontSize: 12),
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),

              // 4-status cards
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      label: 'Có mặt',
                      value: '$present',
                      color: AppColors.present,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _StatCard(
                      label: 'Đi muộn',
                      value: '$late',
                      color: AppColors.late,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: _StatCard(
                      label: 'Có phép',
                      value: '$excused',
                      color: AppColors.excused,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _StatCard(
                      label: 'Vắng',
                      value: '$absent',
                      color: AppColors.absent,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),

              // Real Bar Chart by Status
              Text(
                'Phân bổ trạng thái điểm danh',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.bold,
                  color: context.textPrimary,
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                height: 200,
                child: BarChart(
                  BarChartData(
                    barGroups: [
                      _makeBar(0, present.toDouble(), AppColors.present),
                      _makeBar(1, late.toDouble(), AppColors.late),
                      _makeBar(2, excused.toDouble(), AppColors.excused),
                      _makeBar(3, absent.toDouble(), AppColors.absent),
                    ],
                    titlesData: FlTitlesData(
                      topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                      rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                      bottomTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          getTitlesWidget: (val, _) {
                            const labels = ['Có mặt', 'Đi muộn', 'Có phép', 'Vắng'];
                            final idx = val.toInt();
                            return Padding(
                              padding: const EdgeInsets.only(top: 6),
                              child: Text(
                                idx >= 0 && idx < labels.length ? labels[idx] : '',
                                style: const TextStyle(fontSize: 11),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    borderData: FlBorderData(show: false),
                    gridData: const FlGridData(show: true),
                  ),
                ),
              ),

              if (byClass.isNotEmpty && _selectedClassId == null) ...[
                const SizedBox(height: 24),
                Text(
                  'Theo từng lớp học',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: context.textPrimary,
                  ),
                ),
                const SizedBox(height: 8),
                ...byClass.map((cls) {
                  final score = (cls['conduct_score'] as num?)?.toDouble();
                  return Card(
                    color: context.surfaceCard,
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      title: Text(
                        cls['class_name']?.toString() ?? 'Lớp học',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      subtitle: Text(
                        '${cls['present']} có mặt • ${cls['late']} muộn • ${cls['excused']} phép • ${cls['absent']} vắng',
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            score != null ? '${score.toStringAsFixed(1)}/10' : '—',
                            style: const TextStyle(fontWeight: FontWeight.w900),
                          ),
                          Text(
                            '${cls['attendance_rate'] ?? 0}%',
                            style: TextStyle(fontSize: 11, color: context.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              ],

              if (atRisk.isNotEmpty) ...[
                const SizedBox(height: 24),
                Text(
                  'Học sinh cần chú ý chuyên cần',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: AppColors.error,
                  ),
                ),
                const SizedBox(height: 8),
                ...atRisk.map((stu) {
                  final score = (stu['conduct_score'] as num?)?.toDouble();
                  return Card(
                    color: context.surfaceCard,
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: const Icon(Icons.warning_amber_rounded, color: AppColors.error),
                      title: Text(
                        stu['student_name']?.toString() ?? 'Học sinh',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      subtitle: Text(
                        '${stu['class_name'] ?? ''} • Vắng ${stu['absent']} buổi • Đi muộn ${stu['late']} buổi',
                        style: const TextStyle(fontSize: 12),
                      ),
                      trailing: Text(
                        score != null ? '${score.toStringAsFixed(1)}/10' : '—',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          color: AppColors.error,
                        ),
                      ),
                    ),
                  );
                }),
              ],
            ],
          ],
        ),
      ),
    );
  }

  BarChartGroupData _makeBar(int x, double y, Color color) {
    return BarChartGroupData(
      x: x,
      barRods: [
        BarChartRodData(
          toY: y,
          color: color,
          width: 28,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(6)),
        ),
      ],
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _StatCard({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      color: context.surfaceCard,
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
        child: Column(
          children: [
            Text(
              value,
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: color),
            ),
            const SizedBox(height: 2),
            Text(
              label,
              style: TextStyle(fontSize: 12, color: context.textSecondary, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}
