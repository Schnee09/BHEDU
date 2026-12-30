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

  Future<void> _revokeLink(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Gỡ liên kết phụ huynh?'),
        content: const Text(
          'Tài khoản phụ huynh sẽ không còn quyền xem điểm, chuyên cần và học phí của học sinh này.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Gỡ liên kết')),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      await ref.read(webApiClientProvider).deleteJson(
        '/api/admin/parent-links',
        body: {'id': id},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã gỡ liên kết phụ huynh')),
        );
        await _loadLinks();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi: $e')));
      }
    }
  }

  Future<void> _showDirectLinkDialog() async {
    final parentSearchCtrl = TextEditingController();
    final studentSearchCtrl = TextEditingController();
    List<Map<String, dynamic>> parents = [];
    List<Map<String, dynamic>> students = [];
    String? selectedParentId;
    String? selectedStudentId;
    String relationship = 'parent';
    bool loadingOptions = true;
    bool saving = false;

    Future<void> fetchOptions(StateSetter setModalState) async {
      setModalState(() => loadingOptions = true);
      try {
        final api = ref.read(webApiClientProvider);
        final results = await Future.wait([
          api.getJson(
            '/api/admin/users',
            queryParameters: {
              'role': 'parent',
              'limit': '15',
              if (parentSearchCtrl.text.trim().isNotEmpty) 'search': parentSearchCtrl.text.trim(),
            },
          ),
          api.getJson(
            '/api/admin/students',
            queryParameters: {
              'limit': '15',
              if (studentSearchCtrl.text.trim().isNotEmpty) 'search': studentSearchCtrl.text.trim(),
            },
          ),
        ]);
        final pRaw = results[0]['data'];
        final sRaw = results[1]['data'];
        parents = (pRaw is List ? pRaw : const []).whereType<Map<String, dynamic>>().toList();
        students = (sRaw is List ? sRaw : const []).whereType<Map<String, dynamic>>().toList();
      } catch (_) {
        parents = [];
        students = [];
      } finally {
        setModalState(() => loadingOptions = false);
      }
    }

    bool initialized = false;
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          if (!initialized) {
            initialized = true;
            WidgetsBinding.instance.addPostFrameCallback((_) => fetchOptions(setModalState));
          }
          return Padding(
            padding: EdgeInsets.only(
              left: 16,
              right: 16,
              top: 16,
              bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Liên kết trực tiếp Phụ huynh – Học sinh',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: parentSearchCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Tìm phụ huynh',
                            hintText: 'Tên, SĐT, email...',
                          ),
                          onSubmitted: (_) => fetchOptions(setModalState),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.search),
                        onPressed: () => fetchOptions(setModalState),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  if (loadingOptions)
                    const LinearProgressIndicator()
                  else
                    DropdownButtonFormField<String>(
                      initialValue: parents.any((p) => p['id'] == selectedParentId)
                          ? selectedParentId
                          : null,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Chọn phụ huynh'),
                      items: parents
                          .map(
                            (p) => DropdownMenuItem<String>(
                              value: p['id']?.toString(),
                              child: Text(
                                '${p['full_name'] ?? 'Phụ huynh'} (${p['phone'] ?? p['email'] ?? ''})',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                          .toList(),
                      onChanged: (v) => setModalState(() => selectedParentId = v),
                    ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: studentSearchCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Tìm học sinh',
                            hintText: 'Tên hoặc mã HS...',
                          ),
                          onSubmitted: (_) => fetchOptions(setModalState),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.search),
                        onPressed: () => fetchOptions(setModalState),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  DropdownButtonFormField<String>(
                    initialValue: students.any((s) => s['id'] == selectedStudentId)
                        ? selectedStudentId
                        : null,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Chọn học sinh'),
                    items: students
                        .map(
                          (s) => DropdownMenuItem<String>(
                            value: s['id']?.toString(),
                            child: Text(
                              '${s['full_name'] ?? 'Học sinh'} (${s['student_code'] ?? ''})',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: (v) => setModalState(() => selectedStudentId = v),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: relationship,
                    decoration: const InputDecoration(labelText: 'Mối quan hệ'),
                    items: const [
                      DropdownMenuItem(value: 'parent', child: Text('Bố/Mẹ')),
                      DropdownMenuItem(value: 'father', child: Text('Bố')),
                      DropdownMenuItem(value: 'mother', child: Text('Mẹ')),
                      DropdownMenuItem(value: 'guardian', child: Text('Người giám hộ')),
                      DropdownMenuItem(value: 'grandparent', child: Text('Ông/Bà')),
                      DropdownMenuItem(value: 'other', child: Text('Khác')),
                    ],
                    onChanged: (v) {
                      if (v != null) setModalState(() => relationship = v);
                    },
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    height: 46,
                    child: ElevatedButton(
                      onPressed: saving || selectedParentId == null || selectedStudentId == null
                          ? null
                          : () async {
                              setModalState(() => saving = true);
                              try {
                                await ref.read(webApiClientProvider).postJson(
                                  '/api/admin/parent-links',
                                  body: {
                                    'parent_id': selectedParentId,
                                    'student_id': selectedStudentId,
                                    'relationship': relationship,
                                  },
                                );
                                if (ctx.mounted) Navigator.pop(ctx, true);
                              } catch (e) {
                                if (mounted) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(content: Text('Lỗi: $e')),
                                  );
                                }
                              } finally {
                                if (ctx.mounted) setModalState(() => saving = false);
                              }
                            },
                      child: Text(saving ? 'Đang liên kết...' : 'Liên kết ngay'),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );

    parentSearchCtrl.dispose();
    studentSearchCtrl.dispose();

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã liên kết phụ huynh với học sinh thành công!')),
      );
      await _loadLinks();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Duyệt kết nối Phụ huynh'),
        actions: [
          IconButton(
            icon: const Icon(Icons.person_add_alt_1),
            tooltip: 'Liên kết trực tiếp',
            onPressed: _showDirectLinkDialog,
          ),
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
              ButtonSegment(value: 'rejected', label: Text('Từ chối')),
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
                      : _statusFilter == 'rejected'
                          ? 'Không có yêu cầu bị từ chối.'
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
              final reason = ((link['rejection_reason'] ?? link['notes']) as String?)?.trim() ?? '';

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
                      if (_statusFilter == 'rejected' && reason.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          'Lý do: $reason',
                          style: const TextStyle(fontSize: 12, color: AppColors.error),
                        ),
                      ],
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
                      if (_statusFilter == 'approved' && id.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        OutlinedButton.icon(
                          onPressed: () => _revokeLink(id),
                          icon: const Icon(Icons.link_off, size: 16, color: AppColors.error),
                          label: const Text(
                            'Gỡ liên kết',
                            style: TextStyle(color: AppColors.error),
                          ),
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
