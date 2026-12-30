/// Tuition Matrix Screen - Mobile view for /api/admin/finance/tuition-matrix & tuition-rates
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../data/models/class_model.dart';
import '../../data/repositories/classes_repository.dart';

class TuitionMatrixScreen extends ConsumerStatefulWidget {
  const TuitionMatrixScreen({super.key});

  @override
  ConsumerState<TuitionMatrixScreen> createState() => _TuitionMatrixScreenState();
}

class _TuitionMatrixScreenState extends ConsumerState<TuitionMatrixScreen> {
  final _vnd = NumberFormat('#,###', 'vi_VN');
  bool _loadingMeta = true;
  bool _loadingMatrix = false;
  String? _error;

  List<Map<String, dynamic>> _years = const [];
  List<ClassModel> _classes = const [];
  String? _selectedYearId;
  String? _selectedClassId;
  int _monthCount = 3;

  List<Map<String, dynamic>> _rows = const [];
  Map<String, dynamic> _matrix = const {};
  List<String> _months = const [];
  num? _currentRate;

  @override
  void initState() {
    super.initState();
    _loadMeta();
  }

  List<String> _buildMonths() {
    final now = DateTime.now();
    final list = <String>[];
    for (int i = _monthCount - 1; i >= 0; i--) {
      final dt = DateTime(now.year, now.month - i, 1);
      list.add(DateFormat('yyyy-MM-dd').format(dt));
    }
    return list;
  }

  Future<void> _loadMeta() async {
    setState(() {
      _loadingMeta = true;
      _error = null;
    });
    try {
      final api = ref.read(webApiClientProvider);
      final yearsRes = await api.getJson('/api/admin/academic-years');
      final classes = await ClassesRepository().getClasses();
      final years = (yearsRes['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      final currentYear = years.where((y) => y['is_current'] == true).firstOrNull ?? years.firstOrNull;

      if (!mounted) return;
      setState(() {
        _years = years;
        _classes = classes;
        _selectedYearId = currentYear?['id'] as String?;
        _selectedClassId = classes.isNotEmpty ? classes.first.id : null;
        _loadingMeta = false;
      });
      if (_selectedYearId != null && _selectedClassId != null) {
        await _loadMatrix();
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loadingMeta = false;
      });
    }
  }

  Future<void> _loadMatrix() async {
    if (_selectedYearId == null || _selectedClassId == null) return;
    final months = _buildMonths();
    setState(() {
      _loadingMatrix = true;
      _error = null;
      _months = months;
    });
    try {
      final api = ref.read(webApiClientProvider);
      final res = await Future.wait([
        api.getJson('/api/admin/finance/tuition-matrix', queryParameters: {
          'academic_year_id': _selectedYearId!,
          'class_id': _selectedClassId!,
          'months': months.join(','),
        }),
        api.getJson('/api/admin/finance/tuition-rates', queryParameters: {
          'academic_year_id': _selectedYearId!,
          'class_id': _selectedClassId!,
        }),
      ]);

      final matrixData = res[0]['data'];
      List<Map<String, dynamic>> rows = const [];
      Map<String, dynamic> matrixMap = const {};
      if (matrixData is Map) {
        if (matrixData['students'] is List) {
          rows = (matrixData['students'] as List).whereType<Map<String, dynamic>>().toList();
        }
        if (matrixData['matrix'] is Map) {
          matrixMap = Map<String, dynamic>.from(matrixData['matrix'] as Map);
        }
      } else if (matrixData is List) {
        rows = matrixData.whereType<Map<String, dynamic>>().toList();
      }

      final ratesRaw = res[1]['data'];
      num? rate;
      if (ratesRaw is List && ratesRaw.isNotEmpty && ratesRaw.first is Map) {
        rate = (ratesRaw.first as Map)['monthly_amount'] as num? ?? (ratesRaw.first as Map)['amount'] as num?;
      }

      if (!mounted) return;
      setState(() {
        _rows = rows;
        _matrix = matrixMap;
        _currentRate = rate;
        _loadingMatrix = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loadingMatrix = false;
      });
    }
  }

  Future<void> _updateRateDialog() async {
    if (_selectedYearId == null || _selectedClassId == null) return;
    final amountCtrl = TextEditingController(text: _currentRate?.toInt().toString() ?? '');
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cập nhật mức học phí tháng'),
        content: TextField(
          controller: amountCtrl,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'Số tiền / tháng (VNĐ)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            onPressed: () async {
              final amt = int.tryParse(amountCtrl.text.replaceAll(RegExp(r'\D'), ''));
              if (amt == null || amt <= 0) return;
              try {
                await ref.read(webApiClientProvider).postJson(
                  '/api/admin/finance/tuition-rates',
                  body: {
                    'class_id': _selectedClassId,
                    'academic_year_id': _selectedYearId,
                    'monthly_amount': amt,
                    'effective_from': DateFormat('yyyy-MM-01').format(DateTime.now()),
                  },
                );
                if (ctx.mounted) Navigator.pop(ctx, true);
              } catch (e) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
                  );
                }
              }
            },
            child: const Text('Lưu'),
          ),
        ],
      ),
    );
    amountCtrl.dispose();
    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã cập nhật mức học phí!'), backgroundColor: AppColors.success),
      );
      _loadMatrix();
    }
  }

  Future<void> _toggleCellPayment({
    required String studentId,
    required String studentName,
    required String month,
    required dynamic cell,
  }) async {
    if (_selectedYearId == null || _selectedClassId == null || studentId.isEmpty) return;
    final status = cell is Map ? (cell['status'] ?? '').toString() : '';
    if (status == 'not_applicable') return;

    final isPaid = status == 'paid';
    final nextPaid = !isPaid;
    final monthLabel = month.length >= 7 ? 'T${month.substring(5, 7)}/${month.substring(0, 4)}' : month;
    final total = cell is Map ? (cell['total'] as num?)?.toDouble() : null;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Cập nhật học phí $monthLabel'),
        content: Text(
          '$studentName${total != null && total > 0 ? '\nSố tiền: ${_vnd.format(total)} đ' : ''}\n'
          'Chuyển trạng thái sang: ${nextPaid ? 'Đã đóng' : 'Chưa đóng'}?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(nextPaid ? 'Đánh dấu Đã đóng' : 'Đánh dấu Chưa đóng'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;
    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/finance/tuition-matrix',
        body: {
          'classId': _selectedClassId,
          'academicYearId': _selectedYearId,
          'updates': [
            {
              'studentId': studentId,
              'month': month,
              'paid': nextPaid,
            },
          ],
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Đã cập nhật $studentName ($monthLabel): ${nextPaid ? 'Đã đóng' : 'Chưa đóng'}'),
            backgroundColor: AppColors.success,
          ),
        );
        await _loadMatrix();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi cập nhật: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  (String, Color, bool) _cellStatus(dynamic value) {
    final s = value is Map ? (value['status'] ?? '').toString() : value?.toString() ?? '';
    switch (s) {
      case 'paid':
      case 'true':
        return ('Đã đóng', AppColors.success, true);
      case 'partial':
        return ('Một phần', AppColors.warning, true);
      case 'pending':
      case 'overdue':
        return ('Chưa đóng', AppColors.error, true);
      case 'not_applicable':
        return ('Chưa nhập học', Colors.blueGrey, false);
      case 'not_created':
        return ('Chưa tạo HĐ', Colors.grey, true);
      default:
        return ('Chưa tạo HĐ', Colors.grey, true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Biểu phí học phí'),
        actions: [
          IconButton(
            icon: const Icon(Icons.edit_outlined),
            tooltip: 'Cập nhật mức phí tháng',
            onPressed: _updateRateDialog,
          ),
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadMatrix),
        ],
      ),
      body: _loadingMeta
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                Container(
                  color: context.surfaceCard,
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    children: [
                      if (_years.isNotEmpty)
                        DropdownButtonFormField<String>(
                          initialValue: _selectedYearId,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Năm học', isDense: true, border: OutlineInputBorder()),
                          items: _years
                              .map((y) => DropdownMenuItem(value: y['id'] as String, child: Text((y['name'] as String?) ?? '')))
                              .toList(),
                          onChanged: (v) {
                            setState(() => _selectedYearId = v);
                            _loadMatrix();
                          },
                        ),
                      const SizedBox(height: 10),
                      if (_classes.isNotEmpty)
                        DropdownButtonFormField<String>(
                          initialValue: _selectedClassId,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Lớp học', isDense: true, border: OutlineInputBorder()),
                          items: _classes
                              .map((c) => DropdownMenuItem(value: c.id, child: Text(c.name, overflow: TextOverflow.ellipsis)))
                              .toList(),
                          onChanged: (v) {
                            setState(() => _selectedClassId = v);
                            _loadMatrix();
                          },
                        ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          ChoiceChip(
                            label: const Text('3 tháng'),
                            selected: _monthCount == 3,
                            onSelected: (_) {
                              setState(() => _monthCount = 3);
                              _loadMatrix();
                            },
                          ),
                          const SizedBox(width: 8),
                          ChoiceChip(
                            label: const Text('6 tháng'),
                            selected: _monthCount == 6,
                            onSelected: (_) {
                              setState(() => _monthCount = 6);
                              _loadMatrix();
                            },
                          ),
                          const Spacer(),
                          Text(
                            _currentRate != null ? '${_vnd.format(_currentRate)} đ/tháng' : 'Chưa đặt mức phí',
                            style: const TextStyle(fontWeight: FontWeight.bold, color: AppColors.primary, fontSize: 12),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                Divider(height: 1, color: context.borderSubtle),
                Expanded(
                  child: _loadingMatrix
                      ? const Center(child: CircularProgressIndicator())
                      : _error != null
                          ? Center(child: Padding(padding: const EdgeInsets.all(20), child: Text('Lỗi: $_error', textAlign: TextAlign.center)))
                          : _rows.isEmpty
                              ? Center(
                                  child: Text(
                                    'Chưa có dữ liệu biểu phí cho lớp đã chọn',
                                    style: TextStyle(color: context.textSecondary),
                                  ),
                                )
                              : ListView.builder(
                                  padding: const EdgeInsets.all(14),
                                  itemCount: _rows.length,
                                  itemBuilder: (context, idx) {
                                    final row = _rows[idx];
                                    final studentId = (row['id'] ?? row['student_id'] ?? '').toString();
                                    final name = (row['full_name'] ?? row['student_name'] ?? 'Học sinh').toString();
                                    final code = (row['student_code'] ?? '').toString();
                                    final matrixRow = _matrix[studentId] is Map
                                        ? _matrix[studentId] as Map
                                        : (row['months'] is Map ? row['months'] as Map : const {});
                                    return Card(
                                      color: context.surfaceCard,
                                      margin: const EdgeInsets.only(bottom: 10),
                                      child: Padding(
                                        padding: const EdgeInsets.all(14),
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Row(
                                              children: [
                                                Expanded(
                                                  child: Text(
                                                    name,
                                                    style: TextStyle(fontWeight: FontWeight.bold, color: context.textPrimary),
                                                  ),
                                                ),
                                                if (code.isNotEmpty)
                                                  Text(
                                                    code,
                                                    style: TextStyle(fontSize: 11, color: context.textSecondary),
                                                  ),
                                              ],
                                            ),
                                            const SizedBox(height: 8),
                                            Wrap(
                                              spacing: 6,
                                              runSpacing: 6,
                                              children: _months.map((m) {
                                                final cell = matrixRow[m];
                                                final st = _cellStatus(cell);
                                                final label = m.length >= 7 ? 'T${m.substring(5, 7)}' : m;
                                                return InkWell(
                                                  borderRadius: BorderRadius.circular(10),
                                                  onTap: st.$3
                                                      ? () => _toggleCellPayment(
                                                            studentId: studentId,
                                                            studentName: name,
                                                            month: m,
                                                            cell: cell,
                                                          )
                                                      : null,
                                                  child: Container(
                                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                                    decoration: BoxDecoration(
                                                      color: st.$2.withAlpha(24),
                                                      borderRadius: BorderRadius.circular(10),
                                                      border: Border.all(color: st.$2.withAlpha(70)),
                                                    ),
                                                    child: Text(
                                                      '$label: ${st.$1}',
                                                      style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: st.$2),
                                                    ),
                                                  ),
                                                );
                                              }).toList(),
                                            ),
                                          ],
                                        ),
                                      ),
                                    );
                                  },
                                ),
                ),
              ],
            ),
    );
  }
}
