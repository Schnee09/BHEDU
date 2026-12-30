/// Modal bottom sheets for configuring automated tuition reminders
/// and sending manual reminders to selected students.
library;

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../data/models/tuition_reminder_models.dart';

const _weekdays = <({int value, String label})>[
  (value: 1, label: 'T2'),
  (value: 2, label: 'T3'),
  (value: 3, label: 'T4'),
  (value: 4, label: 'T5'),
  (value: 5, label: 'T6'),
  (value: 6, label: 'T7'),
  (value: 0, label: 'CN'),
];

const _audienceOptions = <({String value, String label, String desc})>[
  (
    value: 'parents_only',
    label: 'Chỉ Phụ huynh',
    desc: 'Gửi tới phụ huynh đã liên kết và duyệt.',
  ),
  (
    value: 'parents_fallback_student',
    label: 'PH + tự gửi HS nếu chưa liên kết',
    desc: 'Ưu tiên phụ huynh; học sinh chưa liên kết sẽ nhận trực tiếp.',
  ),
  (
    value: 'parents_and_students',
    label: 'Cả Phụ huynh & Học sinh',
    desc: 'Gửi đồng thời cho phụ huynh và học sinh.',
  ),
];

Future<void> showTuitionReminderSettingsSheet(
  BuildContext context,
  WebApiClient api,
) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) => _TuitionReminderSettingsSheet(api: api),
  );
}

Future<void> showManualTuitionReminderSheet(
  BuildContext context,
  WebApiClient api, {
  required String academicYearId,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) => _ManualTuitionReminderSheet(
      api: api,
      academicYearId: academicYearId,
    ),
  );
}

class _TuitionReminderSettingsSheet extends StatefulWidget {
  final WebApiClient api;

  const _TuitionReminderSettingsSheet({required this.api});

  @override
  State<_TuitionReminderSettingsSheet> createState() =>
      _TuitionReminderSettingsSheetState();
}

class _TuitionReminderSettingsSheetState
    extends State<_TuitionReminderSettingsSheet> {
  final _searchCtrl = TextEditingController();
  Timer? _searchDebounce;

  bool _loading = true;
  bool _saving = false;
  String? _error;
  bool _cronSecretConfigured = true;

  bool _enabled = true;
  int _sendHour = 15;
  String _scheduleMode = 'daily';
  List<int> _daysOfWeek = [1, 3, 5];
  List<int> _daysOfMonth = [5, 10, 15];
  String _audience = 'parents_only';
  String _invoiceScope = 'due_soon_and_overdue';
  int _daysBeforeDue = 3;
  int _cooldownDays = 7;
  List<ExcludedStudentItem> _excludedStudents = [];
  String? _lastRunDate;
  int _lastSentCount = 0;

  bool _searching = false;
  List<ExcludedStudentItem> _searchResults = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.api.getJson('/api/admin/finance/reminder-settings');
      final data = (res['data'] as Map<String, dynamic>?) ?? {};
      final cfgJson = (data['config'] as Map<String, dynamic>?) ?? {};
      final cfg = TuitionReminderConfigModel.fromJson(cfgJson);
      final rawExcluded = (data['excluded_students'] as List? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(ExcludedStudentItem.fromJson)
          .toList();

      if (!mounted) return;
      setState(() {
        _enabled = cfg.enabled;
        _sendHour = cfg.sendHour;
        _scheduleMode = cfg.scheduleMode;
        _daysOfWeek = List<int>.from(cfg.daysOfWeek);
        _daysOfMonth = List<int>.from(cfg.daysOfMonth);
        _audience = cfg.audience;
        _invoiceScope = cfg.invoiceScope;
        _daysBeforeDue = cfg.daysBeforeDue;
        _cooldownDays = cfg.cooldownDays;
        _excludedStudents = rawExcluded;
        _lastRunDate = cfg.lastAutoRunDate;
        _lastSentCount = cfg.lastAutoSentCount;
        _cronSecretConfigured = data['cronSecretConfigured'] != false;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _onSearchChanged(String query) {
    _searchDebounce?.cancel();
    final trimmed = query.trim();
    if (trimmed.length < 2) {
      setState(() {
        _searchResults = [];
        _searching = false;
      });
      return;
    }
    _searchDebounce = Timer(const Duration(milliseconds: 300), () async {
      setState(() => _searching = true);
      try {
        final res = await widget.api.getJson(
          '/api/students',
          queryParameters: {'search': trimmed, 'limit': '10'},
        );
        final list = (res['data'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ExcludedStudentItem.fromJson)
            .where((item) => item.id.isNotEmpty)
            .toList();
        if (!mounted) return;
        setState(() => _searchResults = list);
      } catch (_) {
        if (mounted) setState(() => _searchResults = []);
      } finally {
        if (mounted) setState(() => _searching = false);
      }
    });
  }

  Future<void> _save() async {
    if (_scheduleMode == 'weekly' && _daysOfWeek.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng chọn ít nhất 1 thứ trong tuần')),
      );
      return;
    }
    if (_scheduleMode == 'monthly' && _daysOfMonth.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng chọn ít nhất 1 ngày trong tháng')),
      );
      return;
    }

    setState(() => _saving = true);
    try {
      final cfg = TuitionReminderConfigModel(
        enabled: _enabled,
        sendHour: _sendHour,
        scheduleMode: _scheduleMode,
        daysOfWeek: _daysOfWeek,
        daysOfMonth: _daysOfMonth,
        audience: _audience,
        invoiceScope: _invoiceScope,
        daysBeforeDue: _daysBeforeDue,
        cooldownDays: _cooldownDays,
        excludedStudentIds: _excludedStudents.map((s) => s.id).toList(),
      );
      await widget.api.putJson(
        '/api/admin/finance/reminder-settings',
        body: cfg.toUpdateJson(),
      );
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã lưu cài đặt nhắc học phí tự động!')),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi lưu cài đặt: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.88,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        builder: (ctx, scrollCtrl) => Column(
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.grey.withValues(alpha: 0.35),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 12, 8),
              child: Row(
                children: [
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Cài đặt nhắc học phí tự động',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                        ),
                        SizedBox(height: 2),
                        Text(
                          'Mặc định 15:00 giờ Việt Nam',
                          style: TextStyle(fontSize: 12, color: Colors.grey),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(24),
                            child: Text(_error!, textAlign: TextAlign.center),
                          ),
                        )
                      : ListView(
                          controller: scrollCtrl,
                          padding: const EdgeInsets.all(16),
                          children: [
                            SwitchListTile(
                              contentPadding: EdgeInsets.zero,
                              title: const Text(
                                'Bật nhắc học phí tự động',
                                style: TextStyle(fontWeight: FontWeight.bold),
                              ),
                              subtitle: _lastRunDate != null
                                  ? Text(
                                      'Gần nhất: $_lastRunDate ($_lastSentCount thông báo)',
                                      style: const TextStyle(fontSize: 12),
                                    )
                                  : const Text(
                                      'Tự động gửi qua app và push notification',
                                      style: TextStyle(fontSize: 12),
                                    ),
                              value: _enabled,
                              onChanged: (v) => setState(() => _enabled = v),
                            ),
                            if (!_cronSecretConfigured) ...[
                              Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: Colors.amber.withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(
                                    color: Colors.amber.withValues(alpha: 0.4),
                                  ),
                                ),
                                child: const Text(
                                  'CRON_SECRET chưa được cấu hình trên Vercel — nhắc tự động sẽ chưa chạy cho tới khi quản trị viên cấu hình khóa bí mật.',
                                  style: TextStyle(fontSize: 12),
                                ),
                              ),
                              const SizedBox(height: 12),
                            ],
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    initialValue: _sendHour.clamp(6, 21),
                                    decoration: const InputDecoration(
                                      labelText: 'Giờ gửi (VN)',
                                    ),
                                    items: List.generate(
                                      16,
                                      (i) => i + 6,
                                    )
                                        .map(
                                          (h) => DropdownMenuItem(
                                            value: h,
                                            child: Text(
                                              '${h.toString().padLeft(2, '0')}:00',
                                            ),
                                          ),
                                        )
                                        .toList(),
                                    onChanged: (v) {
                                      if (v != null) {
                                        setState(() => _sendHour = v);
                                      }
                                    },
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: DropdownButtonFormField<int>(
                                    initialValue: _cooldownDays.clamp(1, 30),
                                    decoration: const InputDecoration(
                                      labelText: 'Chống trùng (ngày)',
                                    ),
                                    items: const [1, 2, 3, 5, 7, 10, 14, 30]
                                        .map(
                                          (d) => DropdownMenuItem(
                                            value: d,
                                            child: Text('$d ngày'),
                                          ),
                                        )
                                        .toList(),
                                    onChanged: (v) {
                                      if (v != null) {
                                        setState(() => _cooldownDays = v);
                                      }
                                    },
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            const Text(
                              'Lịch gửi',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 8),
                            SegmentedButton<String>(
                              segments: const [
                                ButtonSegment(value: 'daily', label: Text('Hàng ngày')),
                                ButtonSegment(value: 'weekly', label: Text('Theo thứ')),
                                ButtonSegment(value: 'monthly', label: Text('Ngày/tháng')),
                              ],
                              selected: {_scheduleMode},
                              onSelectionChanged: (s) {
                                if (s.isNotEmpty) {
                                  setState(() => _scheduleMode = s.first);
                                }
                              },
                            ),
                            if (_scheduleMode == 'weekly') ...[
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: _weekdays.map((d) {
                                  final active = _daysOfWeek.contains(d.value);
                                  return FilterChip(
                                    label: Text(d.label),
                                    selected: active,
                                    onSelected: (selected) {
                                      setState(() {
                                        if (selected) {
                                          _daysOfWeek = [..._daysOfWeek, d.value]
                                            ..sort();
                                        } else {
                                          _daysOfWeek.remove(d.value);
                                        }
                                      });
                                    },
                                  );
                                }).toList(),
                              ),
                            ],
                            if (_scheduleMode == 'monthly') ...[
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: List.generate(28, (i) => i + 1).map((d) {
                                  final active = _daysOfMonth.contains(d);
                                  return FilterChip(
                                    label: Text('$d'),
                                    selected: active,
                                    visualDensity: VisualDensity.compact,
                                    onSelected: (selected) {
                                      setState(() {
                                        if (selected) {
                                          _daysOfMonth = [..._daysOfMonth, d]
                                            ..sort();
                                        } else {
                                          _daysOfMonth.remove(d);
                                        }
                                      });
                                    },
                                  );
                                }).toList(),
                              ),
                            ],
                            const SizedBox(height: 16),
                            const Text(
                              'Đối tượng nhận',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 6),
                            ..._audienceOptions.map((opt) {
                              final selected = _audience == opt.value;
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 6),
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(12),
                                  onTap: () => setState(() => _audience = opt.value),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 10,
                                    ),
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(
                                        color: selected
                                            ? AppColors.success
                                            : Colors.grey.withValues(alpha: 0.3),
                                      ),
                                      color: selected
                                          ? AppColors.success.withValues(alpha: 0.08)
                                          : null,
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(
                                          selected
                                              ? Icons.radio_button_checked
                                              : Icons.radio_button_off,
                                          size: 20,
                                          color: selected
                                              ? AppColors.success
                                              : Colors.grey,
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                opt.label,
                                                style: const TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                opt.desc,
                                                style: const TextStyle(
                                                  fontSize: 11,
                                                  color: Colors.grey,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            }),
                            const SizedBox(height: 10),
                            const Text(
                              'Điều kiện hóa đơn',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 8),
                            SegmentedButton<String>(
                              segments: const [
                                ButtonSegment(
                                  value: 'due_soon_and_overdue',
                                  label: Text('Sắp hạn & Quá hạn'),
                                ),
                                ButtonSegment(
                                  value: 'overdue_only',
                                  label: Text('Chỉ quá hạn'),
                                ),
                              ],
                              selected: {_invoiceScope},
                              onSelectionChanged: (s) {
                                if (s.isNotEmpty) {
                                  setState(() => _invoiceScope = s.first);
                                }
                              },
                            ),
                            if (_invoiceScope == 'due_soon_and_overdue') ...[
                              const SizedBox(height: 10),
                              DropdownButtonFormField<int>(
                                initialValue: _daysBeforeDue.clamp(0, 30),
                                decoration: const InputDecoration(
                                  labelText: 'Nhắc trước hạn đóng',
                                ),
                                items: const [0, 1, 2, 3, 5, 7, 10, 14, 30]
                                    .map(
                                      (d) => DropdownMenuItem(
                                        value: d,
                                        child: Text(d == 0 ? 'Đúng ngày hạn' : 'Trước $d ngày'),
                                      ),
                                    )
                                    .toList(),
                                onChanged: (v) {
                                  if (v != null) {
                                    setState(() => _daysBeforeDue = v);
                                  }
                                },
                              ),
                            ],
                            const SizedBox(height: 18),
                            const Text(
                              'Học sinh tạm miễn nhắc tự động',
                              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                            ),
                            const SizedBox(height: 8),
                            TextField(
                              controller: _searchCtrl,
                              onChanged: _onSearchChanged,
                              decoration: InputDecoration(
                                hintText: 'Tìm tên hoặc mã học sinh...',
                                prefixIcon: const Icon(Icons.search, size: 18),
                                suffixIcon: _searching
                                    ? const Padding(
                                        padding: EdgeInsets.all(12),
                                        child: SizedBox(
                                          width: 14,
                                          height: 14,
                                          child: CircularProgressIndicator(strokeWidth: 2),
                                        ),
                                      )
                                    : null,
                              ),
                            ),
                            if (_searchResults.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Card(
                                margin: EdgeInsets.zero,
                                child: Column(
                                  children: _searchResults.map((s) {
                                    final added = _excludedStudents
                                        .any((item) => item.id == s.id);
                                    return ListTile(
                                      dense: true,
                                      title: Text(s.fullName),
                                      subtitle: s.studentCode != null
                                          ? Text(s.studentCode!)
                                          : null,
                                      trailing: Text(
                                        added ? 'Đã thêm' : '+ Miễn nhắc',
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold,
                                          color: AppColors.success,
                                        ),
                                      ),
                                      onTap: added
                                          ? null
                                          : () {
                                              setState(() {
                                                _excludedStudents = [
                                                  ..._excludedStudents,
                                                  s,
                                                ];
                                                _searchResults = [];
                                                _searchCtrl.clear();
                                              });
                                            },
                                    );
                                  }).toList(),
                                ),
                              ),
                            ],
                            if (_excludedStudents.isNotEmpty) ...[
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: _excludedStudents
                                    .map(
                                      (s) => Chip(
                                        label: Text(
                                          s.studentCode != null
                                              ? '${s.fullName} (${s.studentCode})'
                                              : s.fullName,
                                          style: const TextStyle(fontSize: 12),
                                        ),
                                        onDeleted: () {
                                          setState(() {
                                            _excludedStudents.removeWhere(
                                              (item) => item.id == s.id,
                                            );
                                          });
                                        },
                                      ),
                                    )
                                    .toList(),
                              ),
                            ],
                          ],
                        ),
            ),
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Hủy'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton(
                      onPressed: _loading || _saving || _error != null ? null : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Text('Lưu cài đặt'),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ManualTuitionReminderSheet extends StatefulWidget {
  final WebApiClient api;
  final String academicYearId;

  const _ManualTuitionReminderSheet({
    required this.api,
    required this.academicYearId,
  });

  @override
  State<_ManualTuitionReminderSheet> createState() =>
      _ManualTuitionReminderSheetState();
}

class _ManualTuitionReminderSheetState
    extends State<_ManualTuitionReminderSheet> {
  final _searchCtrl = TextEditingController();
  final _currency = NumberFormat.currency(
    locale: 'vi_VN',
    symbol: 'đ',
    decimalDigits: 0,
  );

  bool _loading = true;
  bool _sending = false;
  String? _error;
  String _audience = 'parents_only';
  List<ReminderStudentSummaryModel> _students = [];
  Set<String> _selectedIds = {};

  @override
  void initState() {
    super.initState();
    _loadPreview();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadPreview() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await widget.api.postJson(
        '/api/admin/finance/reminders',
        body: {
          'academic_year_id': widget.academicYearId,
          'dry_run': true,
        },
      );
      final data = (res['data'] as Map<String, dynamic>?) ?? {};
      final students = (data['students'] as List? ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(ReminderStudentSummaryModel.fromJson)
          .toList();
      final effectiveAudience =
          (data['effectiveAudience'] as String?) ?? 'parents_only';

      if (!mounted) return;
      setState(() {
        _students = students;
        _audience = effectiveAudience;
        _selectedIds = students
            .where((s) => !s.isExcluded)
            .map((s) => s.studentId)
            .toSet();
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    final planned = calculatePlannedNotifications(_students, _selectedIds, _audience);
    if (planned <= 0) return;
    setState(() => _sending = true);
    try {
      final res = await widget.api.postJson(
        '/api/admin/finance/reminders',
        body: {
          'academic_year_id': widget.academicYearId,
          'audience': _audience,
          'student_ids': _selectedIds.toList(),
          'dry_run': false,
        },
      );
      final sentCount =
          ((res['data'] as Map<String, dynamic>?)?['sentCount'] as num?)?.toInt() ?? 0;
      if (!mounted) return;
      Navigator.pop(context);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Đã gửi $sentCount thông báo nhắc học phí!')),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi gửi nhắc: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = q.isEmpty
        ? _students
        : _students.where((s) {
            return s.studentName.toLowerCase().contains(q) ||
                (s.studentCode?.toLowerCase().contains(q) ?? false) ||
                s.classNames.any((c) => c.toLowerCase().contains(q));
          }).toList();
    final planned =
        calculatePlannedNotifications(_students, _selectedIds, _audience);

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.85,
      minChildSize: 0.5,
      maxChildSize: 0.95,
      builder: (ctx, scrollCtrl) => Column(
        children: [
          const SizedBox(height: 10),
          Container(
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: Colors.grey.withValues(alpha: 0.35),
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 8, 8),
            child: Row(
              children: [
                const Expanded(
                  child: Text(
                    'Gửi nhắc học phí',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                  ),
                ),
                TextButton.icon(
                  icon: const Icon(Icons.settings_outlined, size: 16),
                  label: const Text('Tự động'),
                  onPressed: () {
                    Navigator.pop(context);
                    showTuitionReminderSettingsSheet(context, widget.api);
                  },
                ),
                IconButton(
                  icon: const Icon(Icons.close),
                  onPressed: () => Navigator.pop(context),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          if (_loading)
            const Expanded(child: Center(child: CircularProgressIndicator()))
          else if (_error != null)
            Expanded(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(_error!, textAlign: TextAlign.center),
                ),
              ),
            )
          else if (_students.isEmpty)
            const Expanded(
              child: Center(
                child: Text('Không có học sinh nào còn nợ học phí.'),
              ),
            )
          else ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Column(
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'parents_only', label: Text('Chỉ PH')),
                      ButtonSegment(
                        value: 'parents_fallback_student',
                        label: Text('PH/HS'),
                      ),
                      ButtonSegment(
                        value: 'parents_and_students',
                        label: Text('Cả 2'),
                      ),
                    ],
                    selected: {_audience},
                    onSelectionChanged: (s) {
                      if (s.isNotEmpty) setState(() => _audience = s.first);
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _searchCtrl,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      hintText: 'Tìm tên, mã học sinh hoặc lớp...',
                      prefixIcon: Icon(Icons.search, size: 18),
                      isDense: true,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Text(
                        'Đã chọn ${_selectedIds.length}/${_students.length}',
                        style: const TextStyle(fontSize: 12, color: Colors.grey),
                      ),
                      const Spacer(),
                      TextButton(
                        onPressed: () {
                          setState(() {
                            _selectedIds = {
                              ..._selectedIds,
                              ...filtered.map((s) => s.studentId),
                            };
                          });
                        },
                        child: const Text('Chọn tất cả', style: TextStyle(fontSize: 12)),
                      ),
                      TextButton(
                        onPressed: () => setState(() => _selectedIds.clear()),
                        child: const Text('Bỏ chọn', style: TextStyle(fontSize: 12)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Expanded(
              child: ListView.separated(
                controller: scrollCtrl,
                itemCount: filtered.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (_, idx) {
                  final s = filtered[idx];
                  final checked = _selectedIds.contains(s.studentId);
                  return CheckboxListTile(
                    value: checked,
                    onChanged: (v) {
                      setState(() {
                        if (v == true) {
                          _selectedIds.add(s.studentId);
                        } else {
                          _selectedIds.remove(s.studentId);
                        }
                      });
                    },
                    title: Row(
                      children: [
                        Expanded(
                          child: Text(
                            s.studentName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 13,
                            ),
                          ),
                        ),
                        Text(
                          _currency.format(s.totalRemaining),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                            color: AppColors.error,
                          ),
                        ),
                      ],
                    ),
                    subtitle: Text(
                      [
                        if (s.studentCode != null) s.studentCode!,
                        '${s.invoiceCount} HĐ',
                        if (s.classNames.isNotEmpty) s.classNames.join(', '),
                        s.approvedParentCount > 0
                            ? '${s.approvedParentCount} PH'
                            : 'Chưa có PH',
                        if (s.isOverdue) 'Quá hạn',
                        if (s.isExcluded) 'Miễn nhắc',
                      ].join(' • '),
                      style: const TextStyle(fontSize: 11),
                    ),
                  );
                },
              ),
            ),
          ],
          const Divider(height: 1),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 14),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Hủy'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: ElevatedButton(
                    onPressed: _loading || _sending || planned == 0 ? null : _send,
                    child: _sending
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text('Gửi $planned TB'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
