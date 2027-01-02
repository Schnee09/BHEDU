/// Admin & Staff Finance Workspace for BH-EDU Flutter App
/// Backed by the exact same atomic Next.js APIs as the Web dashboard.
library;

import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import '../../config/theme.dart';
import '../../core/services/web_api_client.dart';
import '../../core/ui/ui_components.dart';
import '../../core/utils/vietqr.dart';
import '../../data/repositories/classes_repository.dart';
import '../../data/models/finance_models.dart';
import 'finance_screen.dart';
import 'tuition_reminder_sheets.dart';

class AdminFinanceScreen extends ConsumerStatefulWidget {
  const AdminFinanceScreen({super.key});

  @override
  ConsumerState<AdminFinanceScreen> createState() => _AdminFinanceScreenState();
}

class _AdminFinanceScreenState extends ConsumerState<AdminFinanceScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  final _searchController = TextEditingController();
  Timer? _searchDebounce;

  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _years = [];
  String _selectedYearId = '';
  String _selectedStatus = '';
  String _reportGroupBy = 'class';
  String _ledgerMonth = DateFormat('yyyy-MM').format(DateTime.now());
  bool _loadingLedger = false;
  bool _sharingLedger = false;
  Map<String, dynamic>? _ledgerData;

  Map<String, dynamic> _overview = {};
  List<Map<String, dynamic>> _invoices = [];
  List<Map<String, dynamic>> _payments = [];
  int _invoicePage = 1;
  int _paymentPage = 1;
  bool _hasMoreInvoices = false;
  bool _hasMorePayments = false;
  bool _loadingMoreInvoices = false;
  bool _loadingMorePayments = false;
  List<Map<String, dynamic>> _classes = [];
  Map<String, dynamic> _classSummary = {};
  List<Map<String, dynamic>> _paymentMethods = [];

  final _currency = NumberFormat.currency(locale: 'vi_VN', symbol: 'đ', decimalDigits: 0);

  static String _paymentStatusVi(String status) {
    switch (status.toLowerCase()) {
      case 'completed':
      case 'received':
        return 'Đã thu';
      case 'verified':
        return 'Đã xác minh';
      case 'refunded':
        return 'Đã hoàn tiền';
      case 'pending':
        return 'Chờ xử lý';
      case 'cancelled':
        return 'Đã hủy';
      default:
        return status;
    }
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _loadInitial();
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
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
      final allClasses = await ClassesRepository().getClasses();
      final years = (results[0]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      final methods =
          (results[1]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      final classes = allClasses
          .map((c) => <String, dynamic>{'id': c.id, 'name': c.name})
          .toList();

      String yearId = _selectedYearId;
      if (yearId.isEmpty && years.isNotEmpty) {
        final active = years.where((y) => y['is_current'] == true || y['is_active'] == true);
        yearId = (active.isNotEmpty ? active.first['id'] : years.first['id']) as String? ?? '';
      }

      if (mounted) {
        setState(() {
          _years = years;
          _paymentMethods = methods;
          _classes = classes;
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
        '/api/admin/finance/payments',
        queryParameters: {'academic_year_id': yearId, 'page': '1', 'limit': '30'},
      ),
      api.getJson(
        '/api/admin/finance/class-summary',
        queryParameters: {'academic_year_id': yearId},
      ),
    ]);

    if (!mounted) return;
    final invoicesList =
        (results[1]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
    final paymentsList =
        (results[2]['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
    setState(() {
      _overview = (results[0]['data'] as Map<String, dynamic>?) ?? results[0];
      _invoices = invoicesList;
      _payments = paymentsList;
      _invoicePage = 1;
      _paymentPage = 1;
      _hasMoreInvoices = invoicesList.length >= 30;
      _hasMorePayments = paymentsList.length >= 30;
      _classSummary = (results[3]['data'] as Map<String, dynamic>?) ?? {};
    });
  }

  Future<void> _loadMoreInvoices() async {
    if (_loadingMoreInvoices || !_hasMoreInvoices || _selectedYearId.isEmpty) return;
    setState(() => _loadingMoreInvoices = true);
    try {
      final nextPage = _invoicePage + 1;
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/finance/invoices',
        queryParameters: {
          'academic_year_id': _selectedYearId,
          'page': '$nextPage',
          'limit': '30',
          if (_selectedStatus.isNotEmpty) 'status': _selectedStatus,
          if (_searchController.text.trim().isNotEmpty) 'search': _searchController.text.trim(),
        },
      );
      final batch = (res['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() {
        _invoicePage = nextPage;
        _invoices = [..._invoices, ...batch];
        _hasMoreInvoices = batch.length >= 30;
      });
    } finally {
      if (mounted) setState(() => _loadingMoreInvoices = false);
    }
  }

  Future<void> _loadMorePayments() async {
    if (_loadingMorePayments || !_hasMorePayments || _selectedYearId.isEmpty) return;
    setState(() => _loadingMorePayments = true);
    try {
      final nextPage = _paymentPage + 1;
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/finance/payments',
        queryParameters: {
          'academic_year_id': _selectedYearId,
          'page': '$nextPage',
          'limit': '30',
        },
      );
      final batch = (res['data'] as List? ?? []).whereType<Map<String, dynamic>>().toList();
      if (!mounted) return;
      setState(() {
        _paymentPage = nextPage;
        _payments = [..._payments, ...batch];
        _hasMorePayments = batch.length >= 30;
      });
    } finally {
      if (mounted) setState(() => _loadingMorePayments = false);
    }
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
            icon: const Icon(Icons.schedule_send_outlined),
            tooltip: 'Cài đặt nhắc học phí',
            onPressed: () => showTuitionReminderSettingsSheet(
              context,
              ref.read(webApiClientProvider),
            ),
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
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          tabs: const [
            Tab(text: 'Tổng quan'),
            Tab(text: 'Phiếu báo'),
            Tab(text: 'Biên nhận'),
            Tab(text: 'Báo cáo'),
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
                    _buildPaymentsTab(),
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
                  style: TextStyle(fontSize: 12, color: context.textSecondary),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ElevatedButton.icon(
                      onPressed: _selectedYearId.isEmpty || _classes.isEmpty
                          ? null
                          : _openBulkInvoiceDialog,
                      icon: const Icon(Icons.add_circle_outline, size: 16),
                      label: const Text('Tạo hóa đơn tháng'),
                    ),
                    OutlinedButton.icon(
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
                  onChanged: (_) {
                    _searchDebounce?.cancel();
                    _searchDebounce = Timer(const Duration(milliseconds: 350), () {
                      if (mounted) _refresh();
                    });
                  },
                  onSubmitted: (_) {
                    _searchDebounce?.cancel();
                    _refresh();
                  },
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
                            style: TextStyle(fontSize: 11, color: context.textSecondary),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Tổng: ${_currency.format(total)} • Đã đóng: ${_currency.format(paid)}',
                        style: TextStyle(fontSize: 12, color: context.textSecondary),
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
                                    '[TRUNG TÂM GIÁO DỤC BÙI HOÀNG - PHIẾU BÁO HỌC PHÍ]\n'
                                    'Học sinh: $studentName${studentCode != null ? ' ($studentCode)' : ''}\n'
                                    'Phiếu báo học phí: $invoiceNum\n'
                                    'Còn cần đóng: ${_currency.format(remaining)}\n'
                                    '${bankInfo.isConfigured ? 'NH: ${bankInfo.bankName} • STK: ${bankInfo.accountNumber}\nChủ TK: ${bankInfo.accountHolder}\nNội dung CK: $memo\n' : ''}'
                                    '(Biên nhận nội bộ sẽ cập nhật sau khi đối soát)\n'
                                    'Tra cứu & VietQR: https://bhedu.vercel.app/dashboard/parent/finance';
                                Clipboard.setData(ClipboardData(text: msg));
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Đã sao chép tin nhắn Zalo!')),
                                );
                              },
                              icon: const Icon(Icons.copy, size: 16),
                              label: const Text('Zalo'),
                            ),
                            if (paid == 0 && status != 'cancelled')
                              TextButton.icon(
                                onPressed: () => _openCancelInvoiceDialog(inv),
                                icon: const Icon(Icons.cancel_outlined,
                                    size: 16, color: AppColors.error),
                                label: const Text('Hủy',
                                    style: TextStyle(color: AppColors.error)),
                              ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              );
            }),
          if (_hasMoreInvoices)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Center(
                child: OutlinedButton.icon(
                  onPressed: _loadingMoreInvoices ? null : _loadMoreInvoices,
                  icon: _loadingMoreInvoices
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.expand_more),
                  label: const Text('Tải thêm hóa đơn'),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildPaymentsTab() {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_payments.isEmpty)
            const AppCard(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('Chưa có phiếu thu nào trong năm học này.')),
            )
          else
            ..._payments.map((pay) {
              final student = pay['student'] as Map<String, dynamic>?;
              final studentName = (student?['full_name'] as String?) ?? 'Học sinh';
              final amount = ((pay['amount'] ?? 0) as num).toDouble();
              final refunded = ((pay['refunded_amount'] ?? 0) as num).toDouble();
              final refundable = (amount - refunded) > 0 ? (amount - refunded) : 0.0;
              final status = (pay['status'] as String?) ?? 'received';
              final methodRaw = pay['payment_method'];
              final methodName = methodRaw is Map<String, dynamic>
                  ? (methodRaw['name'] as String?) ?? ''
                  : (pay['payment_method_name'] as String?) ?? '';
              final dateRaw = (pay['payment_date'] as String?) ?? '';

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
                            _currency.format(amount),
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              color: AppColors.success,
                              fontSize: 15,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${methodName.isNotEmpty ? '$methodName • ' : ''}$dateRaw • ${_paymentStatusVi(status)}',
                        style: TextStyle(fontSize: 12, color: context.textSecondary),
                      ),
                      if (refunded > 0)
                        Text(
                          'Đã hoàn: ${_currency.format(refunded)}',
                          style: const TextStyle(fontSize: 12, color: AppColors.warning),
                        ),
                      if (refundable > 0 && status != 'refunded') ...[
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: OutlinedButton.icon(
                            onPressed: () => _openRefundDialog(pay, refundable),
                            icon: const Icon(Icons.undo, size: 16),
                            label: const Text('Hoàn tiền'),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              );
            }),
          if (_hasMorePayments)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Center(
                child: OutlinedButton.icon(
                  onPressed: _loadingMorePayments ? null : _loadMorePayments,
                  icon: _loadingMorePayments
                      ? const SizedBox(
                          width: 14,
                          height: 14,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.expand_more),
                  label: const Text('Tải thêm phiếu thu'),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Future<void> _openBulkInvoiceDialog() async {
    String? classId = _classes.isNotEmpty ? _classes.first['id'] as String? : null;
    final now = DateTime.now();
    final monthCtrl = TextEditingController(
      text: '${now.year}-${now.month.toString().padLeft(2, '0')}-01',
    );
    final dueCtrl = TextEditingController(
      text: '${now.year}-${now.month.toString().padLeft(2, '0')}-10',
    );
    final amountCtrl = TextEditingController();
    final descCtrl = TextEditingController();

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => AlertDialog(
          title: const Text('Tạo hóa đơn tháng theo lớp'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: classId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Lớp học *'),
                  items: _classes
                      .map(
                        (c) => DropdownMenuItem<String>(
                          value: c['id'] as String,
                          child: Text(
                            (c['name'] as String?) ?? '',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (v) => setModalState(() => classId = v),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: monthCtrl,
                  decoration: const InputDecoration(labelText: 'Tháng (YYYY-MM-01) *'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: dueCtrl,
                  decoration: const InputDecoration(labelText: 'Hạn đóng (YYYY-MM-DD) *'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: amountCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Số tiền (để trống = dùng đơn giá chuẩn)',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: descCtrl,
                  decoration: const InputDecoration(labelText: 'Ghi chú (không bắt buộc)'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Tạo hóa đơn')),
          ],
        ),
      ),
    );

    final monthText = monthCtrl.text.trim();
    final dueText = dueCtrl.text.trim();
    final amountText = amountCtrl.text.trim();
    final descText = descCtrl.text.trim();
    monthCtrl.dispose();
    dueCtrl.dispose();
    amountCtrl.dispose();
    descCtrl.dispose();
    if (ok != true || classId == null || !mounted) return;
    try {
      final parsedAmount = double.tryParse(amountText);
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/finance/invoices/bulk',
        body: {
          'class_id': classId,
          'academic_year_id': _selectedYearId,
          'month': monthText,
          'due_date': dueText,
          if (parsedAmount != null && parsedAmount >= 0) 'amount': parsedAmount,
          if (descText.isNotEmpty) 'description': descText,
        },
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã tạo hóa đơn tháng cho lớp thành công!')),
        );
        await _refresh();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi tạo hóa đơn: $e')));
      }
    }
  }

  Future<void> _openCancelInvoiceDialog(Map<String, dynamic> inv) async {
    final reasonCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Hủy hóa đơn ${inv['invoice_number']}'),
        content: TextField(
          controller: reasonCtrl,
          maxLines: 2,
          decoration: const InputDecoration(
            labelText: 'Lý do hủy (tối thiểu 3 ký tự) *',
            hintText: 'VD: Học sinh chuyển lớp',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Đóng')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xác nhận hủy'),
          ),
        ],
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (ok != true || !mounted) return;
    if (reason.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập lý do hủy ít nhất 3 ký tự')),
      );
      return;
    }
    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/finance/invoices/${inv['id']}/cancel',
        body: {'reason': reason},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Đã hủy hóa đơn ${inv['invoice_number']}')),
        );
        await _refresh();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi hủy hóa đơn: $e')));
      }
    }
  }

  Future<void> _openRefundDialog(Map<String, dynamic> pay, double maxRefund) async {
    final amountCtrl = TextEditingController(text: maxRefund.round().toString());
    final reasonCtrl = TextEditingController();
    final idempotencyKey = 'flt-ref-${pay['id']}-${DateTime.now().millisecondsSinceEpoch}';

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hoàn tiền giao dịch'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: amountCtrl,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: 'Số tiền hoàn (tối đa ${maxRefund.round()}) *',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: reasonCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Lý do hoàn tiền *'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
          ElevatedButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Xác nhận')),
        ],
      ),
    );
    final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
    final reason = reasonCtrl.text.trim();
    amountCtrl.dispose();
    reasonCtrl.dispose();
    if (ok != true || !mounted) return;
    if (amount <= 0 || reason.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Vui lòng nhập số tiền hoàn > 0 và lý do ít nhất 3 ký tự'),
        ),
      );
      return;
    }

    try {
      await ref.read(webApiClientProvider).postJson(
        '/api/admin/finance/payments/${pay['id']}/refund',
        headers: {'Idempotency-Key': idempotencyKey},
        body: {'amount': amount, 'reason': reason},
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã ghi nhận hoàn tiền thành công!')),
        );
        await _refresh();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lỗi hoàn tiền: $e')));
      }
    }
  }

  Future<void> _loadLedger() async {
    setState(() => _loadingLedger = true);
    try {
      final res = await ref.read(webApiClientProvider).getJson(
        '/api/admin/finance/ledger',
        queryParameters: {'month': _ledgerMonth},
      );
      if (!mounted) return;
      setState(() {
        _ledgerData = (res['data'] as Map<String, dynamic>?) ?? res;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi tải sổ thu: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _loadingLedger = false);
    }
  }

  void _shiftLedgerMonth(int delta) {
    final parts = _ledgerMonth.split('-');
    if (parts.length != 2) return;
    final year = int.tryParse(parts[0]) ?? DateTime.now().year;
    final month = int.tryParse(parts[1]) ?? DateTime.now().month;
    final shifted = DateTime(year, month + delta, 1);
    setState(() => _ledgerMonth = DateFormat('yyyy-MM').format(shifted));
    _loadLedger();
  }

  Future<void> _shareLedgerCsv() async {
    final csv = (_ledgerData?['csv'] as String?) ?? '';
    if (csv.isEmpty || _sharingLedger) return;
    setState(() => _sharingLedger = true);
    try {
      final tempDir = await getTemporaryDirectory();
      final filename = 'so-thu-hoc-phi-$_ledgerMonth.csv';
      final file = File('${tempDir.path}/$filename');
      await file.writeAsString(csv, flush: true);
      await Share.shareXFiles(
        [XFile(file.path)],
        text: 'Sổ thu học phí tháng $_ledgerMonth - BH-EDU',
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Lỗi xuất sổ thu CSV: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _sharingLedger = false);
    }
  }

  Widget _buildReportsTab() {
    final rows = ((_reportGroupBy == 'class'
            ? _classSummary['byClass']
            : _classSummary['byTeacher']) as List? ??
        [])
        .whereType<Map<String, dynamic>>()
        .toList();

    final ledgerSummary = _ledgerData?['summary'] is Map
        ? _ledgerData!['summary'] as Map<String, dynamic>
        : const <String, dynamic>{};
    final ledgerRows = ((_ledgerData?['rows'] as List?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();

    return RefreshIndicator(
      onRefresh: () async {
        if (_reportGroupBy == 'ledger') {
          await _loadLedger();
        } else {
          await _refresh();
        }
      },
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'class', label: Text('Lớp')),
              ButtonSegment(value: 'teacher', label: Text('Giáo viên')),
              ButtonSegment(value: 'ledger', label: Text('Sổ thu')),
            ],
            selected: {_reportGroupBy},
            onSelectionChanged: (set) {
              final next = set.first;
              setState(() => _reportGroupBy = next);
              if (next == 'ledger' && _ledgerData == null && !_loadingLedger) {
                _loadLedger();
              }
            },
          ),
          const SizedBox(height: 14),
          if (_reportGroupBy == 'ledger') ...[
            AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  IconButton(
                    icon: const Icon(Icons.chevron_left),
                    tooltip: 'Tháng trước',
                    onPressed: _loadingLedger ? null : () => _shiftLedgerMonth(-1),
                  ),
                  Text(
                    'Tháng $_ledgerMonth',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                  IconButton(
                    icon: const Icon(Icons.chevron_right),
                    tooltip: 'Tháng sau',
                    onPressed: _loadingLedger ? null : () => _shiftLedgerMonth(1),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (_loadingLedger)
              const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              )
            else ...[
              Row(
                children: [
                  Expanded(
                    child: _KpiTile(
                      label: 'Thực thu',
                      value: _currency.format(((ledgerSummary['netTotal'] ?? 0) as num).toDouble()),
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _KpiTile(
                      label: 'Tiền mặt (${ledgerSummary['cashCount'] ?? 0})',
                      value: _currency.format(((ledgerSummary['cashNet'] ?? 0) as num).toDouble()),
                      color: AppColors.warning,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              _KpiTile(
                label: 'Chuyển khoản (${ledgerSummary['bankCount'] ?? 0} biên nhận)',
                value: _currency.format(((ledgerSummary['bankNet'] ?? 0) as num).toDouble()),
                color: AppColors.success,
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: ledgerRows.isEmpty || _sharingLedger ? null : _shareLedgerCsv,
                  icon: _sharingLedger
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(Icons.file_download_outlined, size: 18),
                  label: const Text('Xuất & Chia sẻ Sổ thu CSV'),
                ),
              ),
              const SizedBox(height: 12),
              if (ledgerRows.isEmpty)
                const AppCard(
                  padding: EdgeInsets.all(24),
                  child: Center(child: Text('Không có biên nhận nào trong tháng này.')),
                )
              else
                ...ledgerRows.map((row) {
                  final channel = (row['channel'] as String?) ?? 'other';
                  final channelLabel = (row['channelLabel'] as String?) ?? 'Khác';
                  final badgeColor = channel == 'cash'
                      ? AppColors.warning
                      : channel == 'bank_transfer'
                          ? AppColors.success
                          : AppColors.textMuted;
                  final net = ((row['netAmount'] ?? 0) as num).toDouble();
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
                                  (row['studentName'] as String?) ?? 'Học sinh',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                              ),
                              Text(
                                _currency.format(net),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w900,
                                  color: AppColors.success,
                                  fontSize: 14,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${row['receiptNumber'] ?? ''} • ${row['paymentDate'] ?? ''}',
                                  style: TextStyle(fontSize: 12, color: context.textSecondary),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: badgeColor.withAlpha(26),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: Text(
                                  channelLabel,
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: badgeColor,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  );
                }),
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'Sổ thu nội bộ phục vụ đối soát kế toán, không thay thế hóa đơn điện tử (HĐĐT).',
                  style: TextStyle(fontSize: 11, color: context.textSecondary),
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          ] else if (rows.isEmpty)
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
                      Text(sub, style: TextStyle(fontSize: 12, color: context.textSecondary)),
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

    final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
    final refText = refCtrl.text.trim();
    amountCtrl.dispose();
    refCtrl.dispose();
    if (confirmed != true || !mounted) return;
    if (amount <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập số tiền thu lớn hơn 0')),
      );
      return;
    }

    try {
      final api = ref.read(webApiClientProvider);
      await api.postJson(
        '/api/admin/finance/invoices/${inv['id']}/pay',
        headers: {'Idempotency-Key': idempotencyKey},
        body: {
          'amount': amount,
          if (methodId != null) 'payment_method_id': methodId,
          if (refText.isNotEmpty) 'reference_number': refText,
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

    final bankName = bankCtrl.text.trim();
    final acctNumber = acctCtrl.text.replaceAll(RegExp(r'\s+'), '');
    final holderName = holderCtrl.text.trim();
    final branchName = branchCtrl.text.trim();
    bankCtrl.dispose();
    acctCtrl.dispose();
    holderCtrl.dispose();
    branchCtrl.dispose();
    if (ok != true || !mounted) return;
    if (bankName.isEmpty || acctNumber.isEmpty || holderName.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Vui lòng nhập đầy đủ tên ngân hàng, số TK và chủ TK')),
      );
      return;
    }
    try {
      await ref.read(webApiClientProvider).putJson(
        '/api/admin/finance/bank-settings',
        body: {
          'bankName': bankName,
          'accountNumber': acctNumber,
          'accountHolder': holderName,
          'bankBranch': branchName,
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
    if (_selectedYearId.isEmpty) return;
    await showManualTuitionReminderSheet(
      context,
      ref.read(webApiClientProvider),
      academicYearId: _selectedYearId,
    );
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
            style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: context.textSecondary),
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
