/// Parent-Student Link Approval Screen (Duyệt kết nối phụ huynh)
/// Backed by Web API: /api/admin/parent-links
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';

class ParentLinksScreen extends ConsumerStatefulWidget {
  const ParentLinksScreen({super.key});

  @override
  ConsumerState<ParentLinksScreen> createState() => _ParentLinksScreenState();
}

class _ParentLinksScreenState extends ConsumerState<ParentLinksScreen> {
  String _statusFilter = 'pending';
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _links = [];

  @override
  void initState() {
    super.initState();
    _loadLinks();
  }

  Future<void> _loadLinks() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/parent-links',
        queryParameters: {'status': _statusFilter},
      );
      final raw = res['data'] ?? res['links'] ?? [];
      final list = (raw is List ? raw : (raw is Map ? (raw['links'] as List? ?? []) : []))
          .whereType<Map<String, dynamic>>()
          .toList();
      if (mounted) setState(() => _links = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _updateLink(String id, String status) async {
    String? notes;
    if (status == 'rejected') {
      final reasonCtrl = TextEditingController();
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Lý do từ chối'),
          content: TextField(
            controller: reasonCtrl,
            decoration: const InputDecoration(
              labelText: 'Nhập lý do từ chối (tối thiểu 3 ký tự)',
              hintText: 'VD: Sai số điện thoại xác minh',
            ),
            maxLines: 2,
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Hủy'),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Từ chối'),
            ),
          ],
        ),
      );
      final trimmed = reasonCtrl.text.trim();
      reasonCtrl.dispose();
      if (confirmed != true) return;
      if (trimmed.length < 3) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Vui lòng nhập lý do từ chối tối thiểu 3 ký tự'),
            ),
          );
        }
        return;
      }
      notes = trimmed;
    }

    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/admin/parent-links',
        body: {
          'id': id,
          'status': status,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              status == 'approved' ? 'Đã duyệt kết nối!' : 'Đã từ chối kết nối',
            ),
          ),
        );
        await _loadLinks();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Lỗi: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Duyệt kết nối Phụ huynh'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _loadLinks),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'pending', label: Text('Chờ duyệt')),
              ButtonSegment(value: 'approved', label: Text('Đã duyệt')),
            ],
            selected: {_statusFilter},
            onSelectionChanged: (set) {
              setState(() => _statusFilter = set.first);
              _loadLinks();
            },
          ),
          const SizedBox(height: 14),
          if (_loading)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: CircularProgressIndicator(),
              ),
            )
          else if (_error != null)
            AppCard(
              padding: const EdgeInsets.all(14),
              child: Text(_error!, style: const TextStyle(color: AppColors.error)),
            )
          else if (_links.isEmpty)
            AppCard(
              padding: const EdgeInsets.all(24),
              child: Center(
                child: Text(
                  _statusFilter == 'pending'
                      ? 'Không có yêu cầu kết nối phụ huynh nào đang chờ duyệt.'
                      : 'Chưa có liên kết phụ huynh nào.',
                ),
              ),
            )
          else
            ..._links.map((link) {
              final id = (link['id'] as String?) ?? '';
              final parent = link['parent'] as Map<String, dynamic>?;
              final student = link['student'] as Map<String, dynamic>?;
              final parentName = (parent?['full_name'] as String?) ?? 'Phụ huynh';
              final parentPhone = (parent?['phone'] as String?) ?? '';
              final studentName = (student?['full_name'] as String?) ?? 'Học sinh';
              final studentCode = (student?['student_code'] as String?) ?? '';

              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'PH: $parentName${parentPhone.isNotEmpty ? ' ($parentPhone)' : ''}',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'HS: $studentName${studentCode.isNotEmpty ? ' • $studentCode' : ''}',
                        style: TextStyle(fontSize: 13, color: context.textSecondary),
                      ),
                      if (_statusFilter == 'pending' && id.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            ElevatedButton(
                              onPressed: () => _updateLink(id, 'approved'),
                              child: const Text('Duyệt'),
                            ),
                            const SizedBox(width: 8),
                            OutlinedButton(
                              onPressed: () => _updateLink(id, 'rejected'),
                              child: const Text('Từ chối'),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }
}
