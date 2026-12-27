/// Grading Scales Screen - view & create grading scales (/api/admin/grading-scales)
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';

class GradingScalesScreen extends ConsumerStatefulWidget {
  const GradingScalesScreen({super.key});

  @override
  ConsumerState<GradingScalesScreen> createState() => _GradingScalesScreenState();
}

class _GradingScalesScreenState extends ConsumerState<GradingScalesScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _scales = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final json = await ref.read(webApiClientProvider).getJson('/api/admin/grading-scales');
      final raw = json['data'];
      if (!mounted) return;
      setState(() {
        _scales = raw is List ? raw.whereType<Map<String, dynamic>>().toList() : const [];
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = '$e';
        _loading = false;
      });
    }
  }

  Future<void> _openCreateDialog() async {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    bool isDefault = false;

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Tạo khung điểm mới'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Tên khung điểm *',
                    hintText: 'VD: Thang điểm chuẩn 10',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(labelText: 'Mô tả'),
                ),
                const SizedBox(height: 8),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: isDefault,
                  onChanged: (v) => setModalState(() => isDefault = v ?? false),
                  title: const Text('Đặt làm mặc định'),
                ),
                Text(
                  'Mức mặc định: Giỏi (≥ 8.0), Khá (≥ 6.5), Trung bình (≥ 5.0), Chưa đạt (< 5.0).',
                  style: TextStyle(fontSize: 12, color: context.textSecondary),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty) return;
                try {
                  await ref.read(webApiClientProvider).postJson(
                    '/api/admin/grading-scales',
                    body: {
                      'name': nameCtrl.text.trim(),
                      if (descCtrl.text.trim().isNotEmpty) 'description': descCtrl.text.trim(),
                      'is_default': isDefault,
                      'scale': [
                        {'label': 'Giỏi', 'min': 8.0, 'max': 10.0},
                        {'label': 'Khá', 'min': 6.5, 'max': 7.99},
                        {'label': 'Trung bình', 'min': 5.0, 'max': 6.49},
                        {'label': 'Chưa đạt', 'min': 0.0, 'max': 4.99},
                      ],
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
              child: const Text('Tạo mới'),
            ),
          ],
        ),
      ),
    );

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã tạo khung điểm thành công!'), backgroundColor: AppColors.success),
      );
      _load();
    }
  }

  List<String> _tierLabels(dynamic rawScale) {
    if (rawScale is List) {
      return rawScale.map((e) {
        if (e is Map) {
          final label = e['label'] ?? e['grade'] ?? e['name'] ?? '';
          final min = e['min'] ?? e['min_score'] ?? '';
          final max = e['max'] ?? e['max_score'] ?? '';
          return '$label ($min-$max)';
        }
        return e.toString();
      }).toList();
    }
    if (rawScale is Map) {
      return rawScale.entries.map((e) => '${e.key}: ${e.value}').toList();
    }
    return const [];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Khung điểm'),
        actions: [IconButton(icon: const Icon(Icons.refresh), onPressed: _load)],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(child: Padding(padding: const EdgeInsets.all(20), child: Text('Lỗi tải khung điểm: $_error')))
                : _scales.isEmpty
                    ? ListView(
                        children: [
                          const SizedBox(height: 100),
                          Center(child: Text('Chưa có khung điểm nào', style: TextStyle(color: context.textSecondary))),
                        ],
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(14, 12, 14, 80),
                        itemCount: _scales.length,
                        itemBuilder: (context, idx) {
                          final item = _scales[idx];
                          final isDefault = item['is_default'] == true;
                          final tiers = _tierLabels(item['scale']);
                          return Card(
                            color: context.surfaceCard,
                            margin: const EdgeInsets.only(bottom: 12),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(14),
                              side: BorderSide(color: context.borderSubtle),
                            ),
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          (item['name'] as String?) ?? 'Khung điểm',
                                          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: context.textPrimary),
                                        ),
                                      ),
                                      if (isDefault)
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                          decoration: BoxDecoration(
                                            color: AppColors.success.withAlpha(24),
                                            borderRadius: BorderRadius.circular(10),
                                          ),
                                          child: const Text(
                                            'Mặc định',
                                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.success),
                                          ),
                                        ),
                                    ],
                                  ),
                                  if ((item['description'] as String?)?.isNotEmpty == true) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      item['description'] as String,
                                      style: TextStyle(fontSize: 12, color: context.textSecondary),
                                    ),
                                  ],
                                  if (tiers.isNotEmpty) ...[
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 6,
                                      runSpacing: 6,
                                      children: tiers
                                          .map(
                                            (t) => Chip(
                                              label: Text(t, style: const TextStyle(fontSize: 11)),
                                              visualDensity: VisualDensity.compact,
                                            ),
                                          )
                                          .toList(),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          );
                        },
                      ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreateDialog,
        icon: const Icon(Icons.add),
        label: const Text('Tạo khung điểm'),
      ),
    );
  }
}
