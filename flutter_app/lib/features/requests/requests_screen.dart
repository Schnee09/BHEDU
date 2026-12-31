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

  Future<void> _cancelRequest(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hủy đơn trực tuyến'),
        content: const Text('Bạn có chắc chắn muốn hủy đơn đang chờ duyệt này?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Không')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Hủy đơn'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;

    try {
      await ref.read(webApiClientProvider).patchJson(
        '/api/requests/$id',
        body: {'status': 'cancelled'},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Đã hủy đơn thành công'),
            backgroundColor: AppColors.success,
          ),
        );
        _load();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi hủy đơn: $e'), backgroundColor: AppColors.error),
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

    List<Map<String, dynamic>> classOptions = const [];
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/classes',
        queryParameters: {'limit': '100'},
      );
      final raw = res['data'] ?? res['classes'];
      if (raw is List) {
        classOptions = raw.whereType<Map<String, dynamic>>().toList();
      }
    } catch (_) {}

    String requestType = 'leave_absence';
    DateTime requestDate = DateTime.now();
    DateTime? endDate;
    String? targetClassId;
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
              crossAxisAlignment: CrossAxisAlignment.stretch,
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
                    if (v != null) {
                      setModalState(() {
                        requestType = v;
                        if (v != 'leave_absence' && v != 'deferral') {
                          endDate = null;
                        }
                        if (v != 'class_transfer') {
                          targetClassId = null;
                        }
                      });
                    }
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
                    if (picked != null) {
                      setModalState(() {
                        requestDate = picked;
                        if (endDate != null && endDate!.isBefore(requestDate)) {
                          endDate = null;
                        }
                      });
                    }
                  },
                  icon: const Icon(Icons.calendar_today, size: 16),
                  label: Text('Ngày áp dụng: ${DateFormat('dd/MM/yyyy').format(requestDate)}'),
                ),
                if (requestType == 'leave_absence' || requestType == 'deferral') ...[
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () async {
                            final picked = await showDatePicker(
                              context: ctx,
                              initialDate: endDate ?? requestDate,
                              firstDate: requestDate,
                              lastDate: DateTime.now().add(const Duration(days: 365)),
                            );
                            if (picked != null) setModalState(() => endDate = picked);
                          },
                          icon: const Icon(Icons.event, size: 16),
                          label: Text(
                            endDate != null
                                ? 'Đến ngày: ${DateFormat('dd/MM/yyyy').format(endDate!)}'
                                : 'Đến ngày (tùy chọn)',
                          ),
                        ),
                      ),
                      if (endDate != null)
                        IconButton(
                          icon: const Icon(Icons.clear, size: 18),
                          tooltip: 'Xóa ngày kết thúc',
                          onPressed: () => setModalState(() => endDate = null),
                        ),
                    ],
                  ),
                ],
                if (requestType == 'class_transfer' && classOptions.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: targetClassId,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Lớp muốn chuyển đến (tùy chọn)',
                    ),
                    items: [
                      const DropdownMenuItem(value: null, child: Text('-- Không chọn --')),
                      ...classOptions.map(
                        (c) => DropdownMenuItem(
                          value: c['id'] as String?,
                          child: Text((c['name'] as String?) ?? 'Lớp học'),
                        ),
                      ),
                    ],
                    onChanged: (v) => setModalState(() => targetClassId = v),
                  ),
                ],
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
                if (endDate != null && endDate!.isBefore(requestDate)) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(content: Text('Ngày kết thúc không được trước ngày bắt đầu')),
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
                      if (endDate != null)
                        'end_date': DateFormat('yyyy-MM-dd').format(endDate!),
                      if (targetClassId != null && targetClassId!.isNotEmpty)
                        'target_class_id': targetClassId,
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
                ('cancelled', 'Đã hủy'),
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
                                final endDate = (req['end_date'] as String?) ?? '';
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
                                            if (date.isNotEmpty)
                                              endDate.isNotEmpty
                                                  ? 'Ngày: $date → $endDate'
                                                  : 'Ngày: $date',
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
                                        if (canSubmit && status == 'pending') ...[
                                          const SizedBox(height: 12),
                                          Align(
                                            alignment: Alignment.centerRight,
                                            child: OutlinedButton.icon(
                                              style: OutlinedButton.styleFrom(
                                                foregroundColor: AppColors.error,
                                                side: const BorderSide(color: AppColors.error),
                                              ),
                                              onPressed: () => _cancelRequest(id),
                                              icon: const Icon(Icons.cancel_outlined, size: 16),
                                              label: const Text('Hủy đơn'),
                                            ),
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
