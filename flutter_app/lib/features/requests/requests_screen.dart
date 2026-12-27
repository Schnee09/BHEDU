/// Requests Screen - Online student/parent requests (leave, makeup, transfer, deferral) & staff/teacher approval
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../shared/providers/auth_provider.dart';
import '../finance/finance_screen.dart';

class RequestsScreen extends ConsumerStatefulWidget {
  const RequestsScreen({super.key});

  @override
  ConsumerState<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends ConsumerState<RequestsScreen> {
  String _statusFilter = 'all';
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _requests = const [];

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
      final params = <String, String>{
        'limit': '50',
        if (_statusFilter != 'all') 'status': _statusFilter,
      };
      final json = await ref.read(webApiClientProvider).getJson('/api/requests', queryParameters: params);
      final raw = json['data'];
      if (!mounted) return;
      setState(() {
        _requests = raw is List ? raw.whereType<Map<String, dynamic>>().toList() : const [];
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

  String _typeLabel(String type) {
    switch (type) {
      case 'leave_absence':
        return 'Xin nghỉ học';
      case 'makeup_class':
        return 'Xin học bù';
      case 'class_transfer':
        return 'Xin chuyển lớp';
      case 'deferral':
        return 'Xin bảo lưu';
      default:
        return type;
    }
  }

  (String, Color) _statusBadge(String status) {
    switch (status) {
      case 'approved':
        return ('Đã duyệt', AppColors.success);
      case 'rejected':
        return ('Từ chối', AppColors.error);
      case 'cancelled':
        return ('Đã hủy', AppColors.textMuted);
      default:
        return ('Chờ duyệt', AppColors.warning);
    }
  }

  Future<void> _reviewRequest(String id, String nextStatus) async {
    final noteCtrl = TextEditingController();
    final isApprove = nextStatus == 'approved';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isApprove ? 'Phê duyệt đơn' : 'Từ chối đơn'),
        content: TextField(
          controller: noteCtrl,
          maxLines: 3,
          decoration: const InputDecoration(
            labelText: 'Ghi chú người duyệt (tùy chọn)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: isApprove ? AppColors.success : AppColors.error,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(isApprove ? 'Phê duyệt' : 'Từ chối'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/requests/$id',
        body: {
          'status': nextStatus,
          if (noteCtrl.text.trim().isNotEmpty) 'reviewer_note': noteCtrl.text.trim(),
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(isApprove ? 'Đã phê duyệt đơn thành công' : 'Đã từ chối đơn'),
            backgroundColor: AppColors.success,
          ),
        );
        _load();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi: $e'), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _openCreateDialog() async {
    final profile = ref.read(authNotifierProvider).value;
    if (profile == null) return;

    String studentId = profile.id;
    List<({String id, String name})> childOptions = const [];
    if (profile.isParent) {
      final children = await ref.read(parentChildrenProvider.future);
      if (children.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Bạn chưa có học sinh nào được liên kết')),
          );
        }
        return;
      }
      childOptions = children.map((c) => (id: c.studentId, name: c.fullName)).toList();
      studentId = childOptions.first.id;
    }

    String requestType = 'leave_absence';
    DateTime requestDate = DateTime.now();
    final reasonCtrl = TextEditingController();

    if (!mounted) return;
    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Gửi đơn trực tuyến'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (childOptions.isNotEmpty) ...[
                  DropdownButtonFormField<String>(
                    initialValue: studentId,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Học sinh'),
                    items: childOptions
                        .map((c) => DropdownMenuItem(value: c.id, child: Text(c.name)))
                        .toList(),
                    onChanged: (v) {
                      if (v != null) setModalState(() => studentId = v);
                    },
                  ),
                  const SizedBox(height: 12),
                ],
                DropdownButtonFormField<String>(
                  initialValue: requestType,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Loại đơn'),
                  items: const [
                    DropdownMenuItem(value: 'leave_absence', child: Text('Xin nghỉ học')),
                    DropdownMenuItem(value: 'makeup_class', child: Text('Xin học bù')),
                    DropdownMenuItem(value: 'class_transfer', child: Text('Xin chuyển lớp')),
                    DropdownMenuItem(value: 'deferral', child: Text('Xin bảo lưu')),
                  ],
                  onChanged: (v) {
                    if (v != null) setModalState(() => requestType = v);
                  },
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: requestDate,
                      firstDate: DateTime.now().subtract(const Duration(days: 30)),
                      lastDate: DateTime.now().add(const Duration(days: 180)),
                    );
                    if (picked != null) setModalState(() => requestDate = picked);
                  },
                  icon: const Icon(Icons.calendar_today, size: 16),
                  label: Text('Ngày áp dụng: ${DateFormat('dd/MM/yyyy').format(requestDate)}'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Lý do (tối thiểu 5 ký tự) *',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: () async {
                if (reasonCtrl.text.trim().length < 5) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Vui lòng nhập lý do tối thiểu 5 ký tự')),
                  );
                  return;
                }
                try {
                  await ref.read(webApiClientProvider).postJson(
                    '/api/requests',
                    body: {
                      'student_id': studentId,
                      'request_type': requestType,
                      'request_date': DateFormat('yyyy-MM-dd').format(requestDate),
                      'reason': reasonCtrl.text.trim(),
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
              child: const Text('Gửi đơn'),
            ),
          ],
        ),
      ),
    );

    if (created == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Đã gửi đơn trực tuyến thành công!'),
          backgroundColor: AppColors.success,
        ),
      );
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(authNotifierProvider).value;
    final canSubmit = profile?.isStudent == true || profile?.isParent == true;
    final canReview = profile?.isManagement == true || profile?.isTeacher == true;

    return Scaffold(
      backgroundColor: context.scaffoldBg,
      appBar: AppBar(
        title: const Text('Đơn từ trực tuyến'),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
        ],
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
            child: Row(
              children: const [
                ('all', 'Tất cả'),
                ('pending', 'Chờ duyệt'),
                ('approved', 'Đã duyệt'),
                ('rejected', 'Từ chối'),
              ].map((entry) {
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(entry.$2),
                    selected: _statusFilter == entry.$1,
                    onSelected: (_) {
                      setState(() => _statusFilter = entry.$1);
                      _load();
                    },
                  ),
                );
              }).toList(),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: _load,
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text('Lỗi tải đơn từ: $_error', textAlign: TextAlign.center),
                                const SizedBox(height: 10),
                                OutlinedButton(onPressed: _load, child: const Text('Thử lại')),
                              ],
                            ),
                          ),
                        )
                      : _requests.isEmpty
                          ? ListView(
                              children: [
                                const SizedBox(height: 100),
                                Center(
                                  child: Text(
                                    'Chưa có đơn từ nào',
                                    style: TextStyle(color: context.textSecondary),
                                  ),
                                ),
                              ],
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(14),
                              itemCount: _requests.length,
                              itemBuilder: (context, index) {
                                final req = _requests[index];
                                final id = (req['id'] as String?) ?? '';
                                final status = (req['status'] as String?) ?? 'pending';
                                final badge = _statusBadge(status);
                                final type = _typeLabel((req['request_type'] as String?) ?? '');
                                final studentName = req['student'] is Map
                                    ? (req['student'] as Map)['full_name'] as String?
                                    : null;
                                final date = (req['request_date'] as String?) ?? '';
                                final reason = (req['reason'] as String?) ?? '';
                                final reviewerNote = req['reviewer_note'] as String?;

                                return Card(
                                  color: context.surfaceCard,
                                  margin: const EdgeInsets.only(bottom: 10),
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
                                                type,
                                                style: TextStyle(
                                                  fontWeight: FontWeight.bold,
                                                  fontSize: 15,
                                                  color: context.textPrimary,
                                                ),
                                              ),
                                            ),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                              decoration: BoxDecoration(
                                                color: badge.$2.withAlpha(26),
                                                borderRadius: BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                badge.$1,
                                                style: TextStyle(
                                                  color: badge.$2,
                                                  fontWeight: FontWeight.bold,
                                                  fontSize: 11,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          [
                                            if (studentName != null) 'HS: $studentName',
                                            if (date.isNotEmpty) 'Ngày: $date',
                                          ].join(' • '),
                                          style: TextStyle(fontSize: 12, color: context.textSecondary),
                                        ),
                                        const SizedBox(height: 8),
                                        Text(reason, style: TextStyle(color: context.textPrimary)),
                                        if (reviewerNote != null && reviewerNote.trim().isNotEmpty) ...[
                                          const SizedBox(height: 6),
                                          Text(
                                            'Phản hồi: $reviewerNote',
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontStyle: FontStyle.italic,
                                              color: context.textSecondary,
                                            ),
                                          ),
                                        ],
                                        if (canReview && status == 'pending') ...[
                                          const SizedBox(height: 12),
                                          Row(
                                            children: [
                                              Expanded(
                                                child: ElevatedButton.icon(
                                                  style: ElevatedButton.styleFrom(
                                                    backgroundColor: AppColors.success,
                                                  ),
                                                  onPressed: () => _reviewRequest(id, 'approved'),
                                                  icon: const Icon(Icons.check, size: 16),
                                                  label: const Text('Phê duyệt'),
                                                ),
                                              ),
                                              const SizedBox(width: 10),
                                              Expanded(
                                                child: OutlinedButton.icon(
                                                  style: OutlinedButton.styleFrom(
                                                    foregroundColor: AppColors.error,
                                                    side: const BorderSide(color: AppColors.error),
                                                  ),
                                                  onPressed: () => _reviewRequest(id, 'rejected'),
                                                  icon: const Icon(Icons.close, size: 16),
                                                  label: const Text('Từ chối'),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
            ),
          ),
        ],
      ),
      floatingActionButton: canSubmit
          ? FloatingActionButton.extended(
              onPressed: _openCreateDialog,
              icon: const Icon(Icons.add),
              label: const Text('Gửi đơn mới'),
            )
          : null,
    );
  }
}
