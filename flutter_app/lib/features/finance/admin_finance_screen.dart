/// Admin & Staff Finance Workspace for BH-EDU Flutter App
/// Backed by the exact same atomic Next.js APIs as the Web dashboard.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';
import '../../core/utils/vietqr.dart';
import '../../data/models/finance_models.dart';
import 'finance_screen.dart';

class AdminFinanceScreen extends ConsumerStatefulWidget {
  const AdminFinanceScreen({super.key});

  @override
  ConsumerState<AdminFinanceScreen> createState() => _AdminFinanceScreenState();
}

class _AdminFinanceScreenState extends ConsumerState<AdminFinanceScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  final _searchController = TextEditingController();

  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _years = [];
  String _selectedYearId = '';
  String _selectedStatus = '';
  String _reportGroupBy = 'class';

  Map<String, dynamic> _overview = {};
  List<Map<String, dynamic>> _invoices = [];
  Map<String, dynamic> _classSummary = {};
  List<Map<String, dynamic>> _paymentMethods = [];

  final _currency = NumberFormat.currency(locale: 'vi_VN', symbol: 'đ', decimalDigits: 0);

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _loadInitial();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadInitial() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(webApiClientProvider);
      final results = await Future.wait([
        api.getJson('/api/admin/academic-years'),
        api.getJson('/api/admin/finance/payment-methods'),
      ]);
      final years = (results[0]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      final methods =
          (results[1]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();

      String yearId = _selectedYearId;
      if (yearId.isEmpty && years.isNotEmpty) {
        final active = years.where((y) => y['is_current'] == true || y['is_active'] == true);
        yearId = (active.isNotEmpty ? active.first['id'] : years.first['id']) as String? ?? '';
      }

      if (mounted) {
        setState(() {
          _years = years;
          _paymentMethods = methods;
          _selectedYearId = yearId;
        });
      }
      if (yearId.isNotEmpty) {
        await _loadYearData(yearId);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _error = e.toString());
      }
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _loadYearData(String yearId) async {
    final api = ref.read(webApiClientProvider);
    final invoiceQuery = <String, String>{
      'academic_year_id': yearId,
      'page': '1',
      'limit': '30',
      if (_selectedStatus.isNotEmpty) 'status': _selectedStatus,
      if (_searchController.text.trim().isNotEmpty) 'search': _searchController.text.trim(),
    };

    final results = await Future.wait([
      api.getJson('/api/admin/finance/overview', queryParameters: {'academic_year_id': yearId}),
      api.getJson('/api/admin/finance/invoices', queryParameters: invoiceQuery),
      api.getJson(
        '/api/admin/finance/class-summary',
        queryParameters: {'academic_year_id': yearId},
      ),
    ]);

    if (!mounted) return;
    setState(() {
      _overview = (results[0]['data'] as Map<String, dynamic>?) ?? results[0];
      _invoices = (results[1]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      _classSummary = (results[2]['data'] as Map<String, dynamic>?) ?? {};
    });
  }

  Future<void> _refresh() async {
    if (_selectedYearId.isEmpty) {
      await _loadInitial();
      return;
    }
    try {
      await _loadYearData(_selectedYearId);
      ref.invalidate(centerBankInfoProvider);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi tải dữ liệu: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bankInfo = ref.watch(centerBankInfoProvider).valueOrNull ??
        const CenterBankInfo(bankName: '', accountNumber: '', accountHolder: '');

    return Scaffold(
      appBar: AppBar(
        title: const Text('Quản lý Tài chính'),
        actions: [
          IconButton(
            icon: const Icon(Icons.qr_code_2),
            tooltip: 'Cài đặt VietQR',
            onPressed: () => _openBankSettingsDialog(bankInfo),
          ),
          IconButton(
            icon: const Icon(Icons.notifications_active_outlined),
            tooltip: 'Nhắc học phí qua app',
            onPressed: _selectedYearId.isEmpty ? null : _openReminderDialog,
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Làm mới',
            onPressed: _refresh,
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Tổng quan'),
            Tab(text: 'Hóa đơn'),
            Tab(text: 'Báo cáo lớp/GV'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        ElevatedButton(onPressed: _loadInitial, child: const Text('Thử lại')),
                      ],
                    ),
                  ),
                )
              : TabBarView(
                  controller: _tabController,
                  children: [
                    _buildOverviewTab(bankInfo),
                    _buildInvoicesTab(bankInfo),
                    _buildReportsTab(),
                  ],
                ),
    );
  }

  Widget _buildOverviewTab(CenterBankInfo bankInfo) {
    final totalInvoiced = ((_overview['totalInvoiced'] ?? 0) as num).toDouble();
    final totalPaid = ((_overview['totalPaid'] ?? 0) as num).toDouble();
    final totalDebt = ((_overview['totalDebt'] ?? 0) as num).toDouble();
    final paymentRate = ((_overview['paymentRate'] ?? 0) as num).toDouble();

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_years.isNotEmpty) ...[
            DropdownButtonFormField<String>(
              initialValue: _selectedYearId,
              decoration: const InputDecoration(labelText: 'Năm học'),
              items: _years
                  .map(
                    (y) => DropdownMenuItem<String>(
                      value: y['id'] as String,
                      child: Text('Năm học ${y['name'] ?? ''}'),
                    ),
                  )
                  .toList(),
              onChanged: (val) {
                if (val == null) return;
                setState(() => _selectedYearId = val);
                _loadYearData(val);
              },
            ),
            const SizedBox(height: 16),
          ],
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.45,
            children: [
              _KpiTile(
                label: 'Tổng phát hành',
                value: _currency.format(totalInvoiced),
                color: AppColors.info,
              ),
              _KpiTile(
                label: 'Đã thu thực tế',
                value: _currency.format(totalPaid),
                color: AppColors.success,
              ),
              _KpiTile(
                label: 'Còn nợ',
                value: _currency.format(totalDebt),
                color: AppColors.error,
              ),
              _KpiTile(
                label: 'Tỷ lệ thu',
                value: '${paymentRate.toStringAsFixed(1)}%',
                color: AppColors.warning,
              ),
            ],
          ),
          const SizedBox(height: 16),
          AppCard(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Tài khoản VietQR trung tâm',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const SizedBox(height: 6),
                Text(
                  bankInfo.isConfigured
                      ? '${bankInfo.bankName} • STK: ${bankInfo.accountNumber}\nChủ TK: ${bankInfo.accountHolder}'
                      : 'Chưa cấu hình tài khoản ngân hàng VietQR.',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ElevatedButton.icon(
                      onPressed: () => _openBankSettingsDialog(bankInfo),
                      icon: const Icon(Icons.settings, size: 16),
                      label: const Text('Cài đặt VietQR'),
                    ),
                    OutlinedButton.icon(
                      onPressed: _openReminderDialog,
                      icon: const Icon(Icons.notifications_active, size: 16),
                      label: const Text('Nhắc học phí qua app'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInvoicesTab(CenterBankInfo bankInfo) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _searchController,
                  textInputAction: TextInputAction.search,
                  onSubmitted: (_) => _refresh(),
                  decoration: const InputDecoration(
                    hintText: 'Tìm tên hoặc mã học sinh...',
                    prefixIcon: Icon(Icons.search),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(onPressed: _refresh, child: const Text('Lọc')),
            ],
          ),
          const SizedBox(height: 10),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final item in const [
                  ('', 'Tất cả'),
                  ('pending', 'Chờ thu'),
                  ('partial', 'Một phần'),
                  ('overdue', 'Quá hạn'),
                  ('paid', 'Đã đóng'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(item.$2),
                      selected: _selectedStatus == item.$1,
                      onSelected: (_) {
                        setState(() => _selectedStatus = item.$1);
                        _refresh();
                      },
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (_invoices.isEmpty)
            const AppCard(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('Không có hóa đơn phù hợp.')),
            )
          else
            ..._invoices.map((inv) {
              final student = inv['student'] as Map<String, dynamic>?;
              final studentName = (student?['full_name'] as String?) ?? 'Học sinh';
              final studentCode = student?['student_code'] as String?;
              final invoiceNum = (inv['invoice_number'] as String?) ?? '';
              final total = ((inv['total_amount'] ?? 0) as num).toDouble();
              final paid = ((inv['paid_amount'] ?? 0) as num).toDouble();
              final remaining = (total - paid) > 0 ? (total - paid) : 0.0;
              final status = (inv['status'] as String?) ?? 'pending';
              final canPay = status != 'paid' && status != 'cancelled' && remaining > 0;

              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              studentName,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                            ),
                          ),
                          Text(
                            invoiceNum,
                            style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Tổng: ${_currency.format(total)} • Đã đóng: ${_currency.format(paid)}',
                        style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        remaining > 0 ? 'Còn nợ: ${_currency.format(remaining)}' : 'Đã đóng đủ',
                        style: TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                          color: remaining > 0 ? AppColors.error : AppColors.success,
                        ),
                      ),
                      if (canPay) ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            ElevatedButton.icon(
                              onPressed: () => _openPayDialog(inv, remaining),
                              icon: const Icon(Icons.payments_outlined, size: 16),
                              label: const Text('Thu tiền'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () => _openQrSheet(
                                invoiceNumber: invoiceNum,
                                studentName: studentName,
                                studentCode: studentCode,
                                amount: remaining,
                                bankInfo: bankInfo,
                              ),
                              icon: const Icon(Icons.qr_code_2, size: 16),
                              label: const Text('Mã QR'),
                            ),
                            OutlinedButton.icon(
                              onPressed: () {
                                final memo = buildTuitionTransferMemo(
                                  invoiceNumber: invoiceNum,
                                  studentCode: studentCode,
                                  studentName: studentName,
                                );
                                final msg =
                                    '[TRUNG TÂM GIÁO DỤC BÙI HOÀNG - THÔNG BÁO HỌC PHÍ]\n'
                                    'Học sinh: $studentName${studentCode != null ? ' ($studentCode)' : ''}\n'
                                    'Hóa đơn: $invoiceNum\n'
                                    'Còn cần đóng: ${_currency.format(remaining)}\n'
                                    '${bankInfo.isConfigured ? 'NH: ${bankInfo.bankName} • STK: ${bankInfo.accountNumber}\nChủ TK: ${bankInfo.accountHolder}\nNội dung CK: $memo\n' : ''}'
                                    'Tra cứu & VietQR: https://bhedu.vercel.app/dashboard/parent/finance';
                                Clipboard.setData(ClipboardData(text: msg));
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Đã sao chép tin nhắn Zalo!')),
                                );
                              },
                              icon: const Icon(Icons.copy, size: 16),
                              label: const Text('Zalo'),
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

  Widget _buildReportsTab() {
    final rows = ((_reportGroupBy == 'class'
            ? _classSummary['byClass']
            : _classSummary['byTeacher']) as List? ??
        [])
        .whereType<Map<String, dynamic>>()
        .toList();

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'class', label: Text('Theo lớp học')),
              ButtonSegment(value: 'teacher', label: Text('Theo giáo viên')),
            ],
            selected: {_reportGroupBy},
            onSelectionChanged: (set) => setState(() => _reportGroupBy = set.first),
          ),
          const SizedBox(height: 14),
          if (rows.isEmpty)
            const AppCard(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('Chưa có dữ liệu báo cáo.')),
            )
          else
            ...rows.map((row) {
              final title = _reportGroupBy == 'class'
                  ? 'Lớp ${row['className'] ?? ''}'
                  : '${row['teacherName'] ?? ''}';
              final sub = _reportGroupBy == 'class'
                  ? 'GV: ${row['teacherName'] ?? '—'} • ${row['paidCount']}/${row['invoiceCount']} HĐ'
                  : '${row['classCount']} lớp • ${row['paidCount']}/${row['invoiceCount']} HĐ';
              final invoiced = ((row['totalInvoiced'] ?? 0) as num).toDouble();
              final paid = ((row['totalPaid'] ?? 0) as num).toDouble();
              final debt = ((row['totalDebt'] ?? 0) as num).toDouble();
              final rate = ((row['collectionRate'] ?? 0) as num).toDouble();

              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              title,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                            ),
                          ),
                          Text(
                            '${rate.toStringAsFixed(1)}%',
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                      Text(sub, style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                      const SizedBox(height: 8),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('Phải thu: ${_currency.format(invoiced)}',
                              style: const TextStyle(fontSize: 12)),
                          Text('Đã thu: ${_currency.format(paid)}',
                              style: const TextStyle(fontSize: 12, color: AppColors.success)),
                        ],
                      ),
                      if (debt > 0)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            'Còn nợ: ${_currency.format(debt)}',
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: AppColors.error,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Future<void> _openPayDialog(Map<String, dynamic> inv, double remaining) async {
    final amountCtrl = TextEditingController(text: remaining.round().toString());
    final refCtrl = TextEditingController();
    String? methodId = _paymentMethods.isNotEmpty ? _paymentMethods.first['id'] as String? : null;
    final idempotencyKey = 'flt-pay-${inv['id']}-${DateTime.now().millisecondsSinceEpoch}';

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: Text('Ghi nhận thu — ${inv['invoice_number']}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: amountCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Số tiền thu (VNĐ)'),
              ),
              const SizedBox(height: 12),
              if (_paymentMethods.isNotEmpty)
                DropdownButtonFormField<String>(
                  initialValue: methodId,
                  decoration: const InputDecoration(labelText: 'Phương thức'),
                  items: _paymentMethods
                      .map(
                        (m) => DropdownMenuItem<String>(
                          value: m['id'] as String,
                          child: Text((m['name'] as String?) ?? ''),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setModalState(() => methodId = v),
                ),
              const SizedBox(height: 12),
              TextField(
                controller: refCtrl,
                decoration: const InputDecoration(labelText: 'Mã giao dịch / Ghi chú'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Xác nhận')),
          ],
        ),
      ),
    );

    if (confirmed != true || !mounted) return;
    final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
    if (amount <= 0) return;

    try {
      final api = ref.read(webApiClientProvider);
      await api.postJson(
        '/api/admin/finance/invoices/${inv['id']}/pay',
        headers: {'Idempotency-Key': idempotencyKey},
        body: {
          'amount': amount,
          if (methodId != null) 'payment_method_id': methodId,
          if (refCtrl.text.trim().isNotEmpty) 'reference_number': refCtrl.text.trim(),
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã ghi nhận thanh toán thành công!')),
        );
        await _refresh();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi thu tiền: $e')));
      }
    }
  }

  Future<void> _openBankSettingsDialog(CenterBankInfo current) async {
    final bankCtrl = TextEditingController(text: current.bankName);
    final acctCtrl = TextEditingController(text: current.accountNumber);
    final holderCtrl = TextEditingController(text: current.accountHolder);
    final branchCtrl = TextEditingController(text: current.bankBranch);

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cài đặt tài khoản VietQR'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: bankCtrl,
                decoration: const InputDecoration(labelText: 'Tên ngân hàng *'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: acctCtrl,
                decoration: const InputDecoration(labelText: 'Số tài khoản *'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: holderCtrl,
                decoration: const InputDecoration(labelText: 'Chủ tài khoản *'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: branchCtrl,
                decoration: const InputDecoration(labelText: 'Chi nhánh'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Lưu')),
        ],
      ),
    );

    if (ok != true || !mounted) return;
    try {
      await ref.read(webApiClientProvider).putJson(
        '/api/admin/finance/bank-settings',
        body: {
          'bankName': bankCtrl.text.trim(),
          'accountNumber': acctCtrl.text.replaceAll(RegExp(r'\s+'), ''),
          'accountHolder': holderCtrl.text.trim(),
          'bankBranch': branchCtrl.text.trim(),
        },
      );
      ref.invalidate(centerBankInfoProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã lưu tài khoản ngân hàng VietQR!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi lưu: $e')));
      }
    }
  }

  Future<void> _openReminderDialog() async {
    try {
      final api = ref.read(webApiClientProvider);
      final previewRes = await api.postJson(
        '/api/admin/finance/reminders',
        body: {'academic_year_id': _selectedYearId, 'dry_run': true},
      );
      final data = (previewRes['data'] as Map<String, dynamic>?) ?? {};
      final planned = (data['plannedNotifications'] as num?)?.toInt() ?? 0;
      final parents = (data['notifiedParentsCount'] as num?)?.toInt() ?? 0;
      final unpaid = (data['unpaidInvoicesCount'] as num?)?.toInt() ?? 0;

      if (!mounted) return;
      final send = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Nhắc học phí qua app'),
          content: Text(
            'Hiện có $unpaid hóa đơn chưa đóng đủ.\n'
            'Sẽ gửi $planned thông báo tới $parents phụ huynh đã liên kết.',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(
              onPressed: planned > 0 ? () => Navigator.pop(ctx, true) : null,
              child: Text('Gửi $planned thông báo'),
            ),
          ],
        ),
      );

      if (send != true || !mounted) return;
      final sentRes = await api.postJson(
        '/api/admin/finance/reminders',
        body: {'academic_year_id': _selectedYearId, 'dry_run': false},
      );
      final sentCount = ((sentRes['data'] as Map<String, dynamic>?)?['sentCount'] as num?)?.toInt() ?? 0;
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Đã gửi $sentCount thông báo nhắc học phí!')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi gửi nhắc: $e')));
      }
    }
  }

  void _openQrSheet({
    required String invoiceNumber,
    required String studentName,
    String? studentCode,
    required double amount,
    required CenterBankInfo bankInfo,
  }) {
    final memo = buildTuitionTransferMemo(
      invoiceNumber: invoiceNumber,
      studentCode: studentCode,
      studentName: studentName,
    );
    final payload = buildVietQrPayload(
      bankNameOrBin: bankInfo.bankName,
      accountNumber: bankInfo.accountNumber,
      amount: amount,
      description: memo,
    );

    showModalBottomSheet<void>(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'VietQR — $studentName',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
            ),
            const SizedBox(height: 12),
            if (payload != null)
              Container(
                padding: const EdgeInsets.all(10),
                color: Colors.white,
                child: QrImageView(data: payload, size: 200),
              )
            else
              const Text('Chưa cấu hình tài khoản ngân hàng VietQR.'),
            const SizedBox(height: 10),
            Text(
              _currency.format(amount),
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w900,
                color: AppColors.success,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _KpiTile extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _KpiTile({required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            label.toUpperCase(),
            style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: color),
            ),
          ),
        ],
      ),
    );
  }
}
