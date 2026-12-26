import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';
import '../../config/theme.dart';
import '../../core/ui/ui_components.dart';
import '../../core/utils/vietqr.dart';
import '../../data/models/finance_models.dart';
import '../../data/repositories/finance_repository.dart';
import '../../shared/providers/auth_provider.dart';
import 'admin_finance_screen.dart';

final financeRepoProvider = Provider((ref) => FinanceRepository());

final parentChildrenProvider =
    FutureProvider.autoDispose<List<LinkedChildModel>>((ref) async {
  final profile = ref.watch(authNotifierProvider).value;
  if (profile == null || !profile.isParent) return [];
  return ref.watch(financeRepoProvider).getApprovedChildren(profile.id);
});

final selectedChildIdProvider = StateProvider.autoDispose<String?>((ref) => null);

final centerBankInfoProvider = FutureProvider.autoDispose<CenterBankInfo>((ref) async {
  return ref.watch(financeRepoProvider).getCenterBankInfo();
});

final activeFinanceStudentIdProvider = Provider.autoDispose<String?>((ref) {
  final profile = ref.watch(authNotifierProvider).value;
  if (profile == null) return null;
  if (profile.isParent) {
    final children = ref.watch(parentChildrenProvider).valueOrNull ?? [];
    final selected = ref.watch(selectedChildIdProvider);
    if (selected != null && children.any((c) => c.studentId == selected)) {
      return selected;
    }
    return children.isNotEmpty ? children.first.studentId : null;
  }
  return profile.id;
});

final studentInvoicesProvider =
    FutureProvider.autoDispose<List<InvoiceModel>>((ref) async {
  final studentId = ref.watch(activeFinanceStudentIdProvider);
  if (studentId == null) return [];
  return ref.watch(financeRepoProvider).getInvoices(studentId);
});

final studentPaymentsProvider =
    FutureProvider.autoDispose<List<PaymentModel>>((ref) async {
  final studentId = ref.watch(activeFinanceStudentIdProvider);
  if (studentId == null) return [];
  return ref.watch(financeRepoProvider).getPayments(studentId);
});

class FinanceScreen extends ConsumerWidget {
  const FinanceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authNotifierProvider).value;
    if (profile?.isManagement == true) {
      return const AdminFinanceScreen();
    }
    final childrenAsync = ref.watch(parentChildrenProvider);
    final activeStudentId = ref.watch(activeFinanceStudentIdProvider);
    final invoicesAsync = ref.watch(studentInvoicesProvider);
    final bankInfo = ref.watch(centerBankInfoProvider).valueOrNull ??
        const CenterBankInfo(bankName: '', accountNumber: '', accountHolder: '');

    final currencyFormat = NumberFormat.currency(
      locale: 'vi_VN',
      symbol: 'đ',
      decimalDigits: 0,
    );

    final children = childrenAsync.valueOrNull ?? [];
    final activeChild = children.where((c) => c.studentId == activeStudentId).firstOrNull;

    return Scaffold(
      appBar: AppBar(
        title: Text(profile?.isParent == true ? 'Học phí của con' : 'Tài chính & Học phí'),
        actions: [
          if (activeStudentId != null)
            IconButton(
              icon: const Icon(Icons.description_outlined),
              tooltip: 'Phiếu liên lạc tháng',
              onPressed: () => context.push('/students/$activeStudentId/monthly-report'),
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.invalidate(parentChildrenProvider);
              ref.invalidate(studentInvoicesProvider);
              ref.invalidate(centerBankInfoProvider);
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(parentChildrenProvider);
          ref.invalidate(studentInvoicesProvider);
          ref.invalidate(centerBankInfoProvider);
          await ref.read(studentInvoicesProvider.future);
        },
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Parent Child Switcher
              if (profile?.isParent == true) ...[
                childrenAsync.when(
                  data: (list) {
                    if (list.isEmpty) {
                      return const AppCard(
                        padding: EdgeInsets.all(16),
                        child: Text(
                          'Tài khoản phụ huynh chưa được liên kết với học sinh nào. Vui lòng liên hệ lễ tân trung tâm.',
                          style: TextStyle(fontSize: 13),
                        ),
                      );
                    }
                    return SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: list.map((child) {
                          final isSelected = child.studentId == activeStudentId;
                          return Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(
                                child.studentCode != null
                                    ? '${child.fullName} (${child.studentCode})'
                                    : child.fullName,
                              ),
                              selected: isSelected,
                              onSelected: (_) {
                                ref.read(selectedChildIdProvider.notifier).state =
                                    child.studentId;
                              },
                            ),
                          );
                        }).toList(),
                      ),
                    );
                  },
                  loading: () => const LinearProgressIndicator(),
                  error: (e, _) => Text('Không thể tải danh sách con: $e'),
                ),
                const SizedBox(height: 16),
              ],

              // Summary + Invoice list
              invoicesAsync.when(
                data: (invoices) {
                  final totalInvoiced =
                      invoices.fold<double>(0, (sum, inv) => sum + inv.totalAmount);
                  final totalPaid =
                      invoices.fold<double>(0, (sum, inv) => sum + inv.paidAmount);
                  final totalDebt =
                      invoices.fold<double>(0, (sum, inv) => sum + inv.remainingAmount);
                  final unpaidCount = invoices.where((inv) => inv.isPayable).length;

                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _SummaryHeroCard(
                        totalInvoiced: totalInvoiced,
                        totalPaid: totalPaid,
                        totalDebt: totalDebt,
                        unpaidCount: unpaidCount,
                        currencyFormat: currencyFormat,
                      ),
                      const SizedBox(height: 20),
                      SectionHeader(title: 'Danh sách hóa đơn (${invoices.length})'),
                      const SizedBox(height: 8),
                      if (invoices.isEmpty)
                        const AppCard(
                          padding: EdgeInsets.all(24),
                          child: Center(
                            child: Text(
                              'Chưa có hóa đơn học phí nào.',
                              style: TextStyle(color: AppColors.textSecondary),
                            ),
                          ),
                        )
                      else
                        ...invoices.map(
                          (inv) => Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: _InvoiceCard(
                              invoice: inv,
                              currencyFormat: currencyFormat,
                              onOpenQr: inv.isPayable
                                  ? () => _showVietQrSheet(
                                        context: context,
                                        invoice: inv,
                                        studentName:
                                            activeChild?.fullName ?? profile?.fullName ?? '',
                                        studentCode:
                                            activeChild?.studentCode ?? profile?.studentCode,
                                        bankInfo: bankInfo,
                                        currencyFormat: currencyFormat,
                                      )
                                  : null,
                            ),
                          ),
                        ),
                    ],
                  );
                },
                loading: () => const Center(
                  child: Padding(
                    padding: EdgeInsets.all(32),
                    child: CircularProgressIndicator(),
                  ),
                ),
                error: (e, _) => Center(child: Text('Lỗi tải hóa đơn: $e')),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showVietQrSheet({
    required BuildContext context,
    required InvoiceModel invoice,
    required String studentName,
    String? studentCode,
    required CenterBankInfo bankInfo,
    required NumberFormat currencyFormat,
  }) {
    final memo = buildTuitionTransferMemo(
      invoiceNumber: invoice.invoiceNumber,
      studentCode: studentCode,
      studentName: studentName,
    );
    final payload = buildVietQrPayload(
      bankNameOrBin: bankInfo.bankName,
      accountNumber: bankInfo.accountNumber,
      amount: invoice.remainingAmount,
      description: memo,
    );

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.grey.shade400,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 16),
            Text(
              'Chuyển khoản VietQR',
              style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            Text(
              '${invoice.invoiceNumber}${invoice.className != null ? ' • Lớp ${invoice.className}' : ''}',
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
            ),
            const SizedBox(height: 16),
            if (payload != null)
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: QrImageView(
                  data: payload,
                  version: QrVersions.auto,
                  size: 210,
                ),
              )
            else
              const Padding(
                padding: EdgeInsets.all(16),
                child: Text(
                  'Trung tâm chưa cấu hình tài khoản ngân hàng VietQR. Vui lòng liên hệ lễ tân.',
                  textAlign: TextAlign.center,
                ),
              ),
            const SizedBox(height: 16),
            Text(
              currencyFormat.format(invoice.remainingAmount),
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w900,
                color: AppColors.success,
              ),
            ),
            if (bankInfo.isConfigured) ...[
              const SizedBox(height: 12),
              _CopyRow(label: 'Ngân hàng', value: bankInfo.bankName),
              _CopyRow(
                label: 'Số tài khoản',
                value: bankInfo.accountNumber,
                canCopy: true,
              ),
              if (bankInfo.accountHolder.isNotEmpty)
                _CopyRow(label: 'Chủ tài khoản', value: bankInfo.accountHolder),
              _CopyRow(label: 'Nội dung CK', value: memo, canCopy: true),
            ],
          ],
        ),
      ),
    );
  }
}

class _SummaryHeroCard extends StatelessWidget {
  final double totalInvoiced;
  final double totalPaid;
  final double totalDebt;
  final int unpaidCount;
  final NumberFormat currencyFormat;

  const _SummaryHeroCard({
    required this.totalInvoiced,
    required this.totalPaid,
    required this.totalDebt,
    required this.unpaidCount,
    required this.currencyFormat,
  });

  @override
  Widget build(BuildContext context) {
    return GradientContainer(
      colors: totalDebt > 0
          ? [const Color(0xFFD97706), const Color(0xFFB45309)]
          : [const Color(0xFF059669), const Color(0xFF047857)],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            totalDebt > 0 ? 'CÒN CẦN ĐÓNG ($unpaidCount HÓA ĐƠN)' : 'ĐÃ HOÀN THÀNH HỌC PHÍ',
            style: const TextStyle(
              color: Colors.white70,
              fontSize: 11,
              fontWeight: FontWeight.bold,
              letterSpacing: 1,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            currencyFormat.format(totalDebt),
            style: const TextStyle(
              color: Colors.white,
              fontSize: 28,
              fontWeight: FontWeight.w900,
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Tổng: ${currencyFormat.format(totalInvoiced)}',
                  style: const TextStyle(color: Colors.white70, fontSize: 12),
                ),
              ),
              Text(
                'Đã đóng: ${currencyFormat.format(totalPaid)}',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _InvoiceCard extends StatelessWidget {
  final InvoiceModel invoice;
  final NumberFormat currencyFormat;
  final VoidCallback? onOpenQr;

  const _InvoiceCard({
    required this.invoice,
    required this.currencyFormat,
    this.onOpenQr,
  });

  @override
  Widget build(BuildContext context) {
    final isPaid = invoice.status == InvoiceStatus.paid || invoice.remainingAmount == 0;
    final dateFmt = DateFormat('dd/MM/yyyy');

    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  invoice.invoiceNumber,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: (isPaid ? AppColors.success : AppColors.warning).withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  isPaid ? 'Đã đóng đủ' : invoice.status.labelVi,
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                    color: isPaid ? AppColors.success : AppColors.warning,
                  ),
                ),
              ),
            ],
          ),
          if (invoice.className != null) ...[
            const SizedBox(height: 4),
            Text(
              'Lớp ${invoice.className}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.primary,
              ),
            ),
          ],
          const SizedBox(height: 6),
          Text(
            'Ngày lập: ${dateFmt.format(invoice.issueDate)} • Hạn đóng: ${dateFmt.format(invoice.dueDate)}',
            style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Tổng: ${currencyFormat.format(invoice.totalAmount)}',
                      style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                    Text(
                      isPaid
                          ? 'Đã đóng: ${currencyFormat.format(invoice.paidAmount)}'
                          : 'Còn cần đóng: ${currencyFormat.format(invoice.remainingAmount)}',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: isPaid ? AppColors.success : AppColors.warning,
                      ),
                    ),
                  ],
                ),
              ),
              if (onOpenQr != null)
                ElevatedButton.icon(
                  onPressed: onOpenQr,
                  icon: const Icon(Icons.qr_code_2, size: 18),
                  label: const Text('VietQR'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CopyRow extends StatelessWidget {
  final String label;
  final String value;
  final bool canCopy;

  const _CopyRow({
    required this.label,
    required this.value,
    this.canCopy = false,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          SizedBox(
            width: 105,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
            ),
          ),
          if (canCopy)
            IconButton(
              icon: const Icon(Icons.copy, size: 16),
              tooltip: 'Sao chép',
              onPressed: () {
                Clipboard.setData(ClipboardData(text: value));
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Đã sao chép $label')),
                );
              },
            ),
        ],
      ),
    );
  }
}
