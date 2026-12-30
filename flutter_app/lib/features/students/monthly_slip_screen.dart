/// Student Monthly Progress Slip Screen (Phiếu liên lạc tháng)
/// Backed by Web API: GET /api/students/:id/monthly-slip?month=YYYY-MM
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class MonthlySlipScreen extends ConsumerStatefulWidget {
  final String studentId;

  const MonthlySlipScreen({super.key, required this.studentId});

  @override
  ConsumerState<MonthlySlipScreen> createState() => _MonthlySlipScreenState();
}

class _MonthlySlipScreenState extends ConsumerState<MonthlySlipScreen> {
  late DateTime _selectedMonth;
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _slip;

  final _currency = NumberFormat.currency(locale: 'vi_VN', symbol: 'đ', decimalDigits: 0);

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _selectedMonth = DateTime(now.year, now.month, 1);
    _loadSlip();
  }

  String get _monthParam =>
      '${_selectedMonth.year}-${_selectedMonth.month.toString().padLeft(2, '0')}';

  String get _monthLabel =>
      '${_selectedMonth.month.toString().padLeft(2, '0')}/${_selectedMonth.year}';

  Future<void> _loadSlip() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/students/${widget.studentId}/monthly-slip',
        queryParameters: {'month': _monthParam},
      );
      if (mounted) {
        setState(() => _slip = (res['data'] as Map<String, dynamic>?) ?? res);
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _shiftMonth(int delta) {
    setState(() {
      _selectedMonth = DateTime(_selectedMonth.year, _selectedMonth.month + delta, 1);
    });
    _loadSlip();
  }

  void _copyZalo() {
    final slip = _slip;
    if (slip == null) return;
    final student = (slip['student'] as Map<String, dynamic>?) ?? {};
    final summary = (slip['summary'] as Map<String, dynamic>?) ?? {};
    final att = (summary['attendance'] as Map<String, dynamic>?) ?? {};
    final grades = (summary['grades'] as Map<String, dynamic>?) ?? {};
    final finance = summary['finance'] as Map<String, dynamic>?;
    final classes = (slip['classes'] as List? ?? [])
        .whereType<Map<String, dynamic>>()
        .map((c) => c['name']?.toString() ?? '')
        .where((s) => s.isNotEmpty)
        .toList();

    final lines = <String>[
      '[TRUNG TÂM GIÁO DỤC BÙI HOÀNG - PHIẾU LIÊN LẠC THÁNG $_monthLabel]',
      'Kính gửi Quý Phụ huynh học sinh ${student['full_name'] ?? ''}${student['student_code'] != null ? ' (${student['student_code']})' : ''},',
      if (classes.isNotEmpty) '- Lớp đang học: ${classes.join(', ')}',
      if ((att['total'] as num? ?? 0) > 0 && att['rate'] != null)
        '- Chuyên cần: Có mặt ${att['present'] ?? 0}/${att['total'] ?? 0} buổi (Đi muộn: ${att['late'] ?? 0}, Có phép: ${att['excused'] ?? 0}, Vắng: ${att['absent'] ?? 0} • Tỷ lệ: ${att['rate']}%${att['score'] != null ? ' • Điểm CC: ${att['score']}/10' : ''}).'
      else
        '- Chuyên cần: Chưa có dữ liệu điểm danh.',
      if ((grades['count'] as num? ?? 0) > 0)
        '- Kết quả học tập: ${grades['count']} đầu điểm, TB ${grades['average']}.'
      else
        '- Kết quả học tập: Chưa có đầu điểm mới trong tháng $_monthLabel.',
    ];

    if (finance != null) {
      final debt = ((finance['totalDebt'] ?? 0) as num).toDouble();
      final paid = ((finance['totalPaid'] ?? 0) as num).toDouble();
      if (debt > 0) {
        lines.add(
          '- Học phí tháng $_monthLabel: Đã đóng ${_currency.format(paid)} • Còn cần đóng ${_currency.format(debt)}.',
        );
      } else {
        lines.add('- Học phí tháng $_monthLabel: Đã hoàn thành đầy đủ.');
      }
    }

    Clipboard.setData(ClipboardData(text: lines.join('\n')));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Đã sao chép Phiếu liên lạc để gửi Zalo!')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final student = (_slip?['student'] as Map<String, dynamic>?) ?? {};
    final summary = (_slip?['summary'] as Map<String, dynamic>?) ?? {};
    final att = (summary['attendance'] as Map<String, dynamic>?) ?? {};
    final grades = (_slip?['grades'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
    final finance = summary['finance'] as Map<String, dynamic>?;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Phiếu liên lạc tháng'),
        actions: [
          IconButton(
            icon: const Icon(Icons.copy),
            tooltip: 'Sao chép gửi Zalo',
            onPressed: _slip == null ? null : _copyZalo,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(
                  icon: const Icon(Icons.chevron_left),
                  onPressed: () => _shiftMonth(-1),
                ),
                Text(
                  'Tháng $_monthLabel',
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                ),
                IconButton(
                  icon: const Icon(Icons.chevron_right),
                  onPressed: () => _shiftMonth(1),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          if (_loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: CircularProgressIndicator(),
              ),
            )
          else if (_error != null)
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Text(_error!, style: const TextStyle(color: AppColors.error)),
            )
          else ...[
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'TRUNG TÂM GIÁO DỤC BÙI HOÀNG',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w800,
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    (student['full_name'] as String?) ?? 'Học sinh',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900),
                  ),
                  if (student['student_code'] != null)
                    Text(
                      'Mã HS: ${student['student_code']}',
                      style: TextStyle(fontSize: 12, color: context.textSecondary),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            const SectionHeader(title: '1. Chuyên cần tháng'),
            const SizedBox(height: 8),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 2.2,
              children: [
                _MiniStat(label: 'Có mặt', value: '${att['present'] ?? 0}/${att['total'] ?? 0}', color: AppColors.success),
                _MiniStat(
                  label: 'Điểm CC',
                  value: (att['total'] as num? ?? 0) > 0 && att['score'] != null
                      ? '${att['score']}/10 (${att['rate']}%)'
                      : '—',
                  color: AppColors.info,
                ),
                _MiniStat(label: 'Đi muộn', value: '${att['late'] ?? 0}', color: AppColors.warning),
                _MiniStat(label: 'Vắng', value: '${att['absent'] ?? 0}', color: AppColors.error),
              ],
            ),
            const SizedBox(height: 14),
            const SectionHeader(title: '2. Kết quả kiểm tra trong tháng'),
            const SizedBox(height: 8),
            if (grades.isEmpty)
              AppCard(
                padding: EdgeInsets.all(16),
                child: Text('Chưa có đầu điểm mới trong tháng này.',
                    style: TextStyle(color: context.textSecondary)),
              )
            else
              ...grades.map((g) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: AppCard(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${g['className'] ?? g['subjectName'] ?? 'Môn học'} (${g['componentType'] ?? 'Kiểm tra'})',
                              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                            ),
                          ),
                          Text(
                            '${g['score'] ?? '—'}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 16,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  )),
            if (finance != null) ...[
              const SizedBox(height: 14),
              const SectionHeader(title: '3. Tình hình học phí tháng'),
              const SizedBox(height: 8),
              AppCard(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Tổng học phí: ${_currency.format(((finance['totalInvoiced'] ?? 0) as num).toDouble())}',
                      style: const TextStyle(fontSize: 13),
                    ),
                    Text(
                      'Đã đóng: ${_currency.format(((finance['totalPaid'] ?? 0) as num).toDouble())}',
                      style: const TextStyle(fontSize: 13, color: AppColors.success),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Còn cần đóng: ${_currency.format(((finance['totalDebt'] ?? 0) as num).toDouble())}',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: AppColors.warning,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _MiniStat({required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: TextStyle(fontSize: 12, color: context.textSecondary)),
          Text(value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: color)),
        ],
      ),
    );
  }
}
