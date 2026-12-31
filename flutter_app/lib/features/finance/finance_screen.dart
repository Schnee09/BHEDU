import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import '../../config/theme.dart';
import '../../core/ui/ui_components.dart';
import '../../core/utils/vietqr.dart';
import '../../data/models/finance_models.dart';
import '../../data/repositories/finance_repository.dart';
import '../../shared/providers/auth_provider.dart';
import 'admin_finance_screen.dart';

final financeRepoProvider = Provider((ref) => FinanceRepository());

final parentLinksProvider =
    FutureProvider.autoDispose<List<ParentLinkModel>>((ref) async {
  final profile = ref.watch(authNotifierProvider).value;
  if (profile == null || !profile.isParent) return [];
  return ref.watch(financeRepoProvider).getAllParentLinks();
});

final parentChildrenProvider =
    FutureProvider.autoDispose<List<LinkedChildModel>>((ref) async {
  final profile = ref.watch(authNotifierProvider).value;
  if (profile == null || !profile.isParent) return [];
  final links = await ref.watch(parentLinksProvider.future);
  return links.where((l) => l.isApproved).map((l) => l.toLinkedChild()).toList();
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
              ref.invalidate(studentPaymentsProvider);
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
                      SectionHeader(title: 'Danh sách phiếu báo học phí (${invoices.length})'),
                      const SizedBox(height: 8),
                      if (invoices.isEmpty)
                        AppCard(
                          padding: EdgeInsets.all(24),
                          child: Center(
                            child: Text(
                              'Chưa có phiếu báo học phí nào.',
                              style: TextStyle(color: context.textSecondary),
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
                      const SizedBox(height: 12),
                      Consumer(
                        builder: (context, ref, _) {
                          final paymentsAsync = ref.watch(studentPaymentsProvider);
                          return paymentsAsync.when(
                            data: (payments) {
                              if (payments.isEmpty) return const SizedBox.shrink();
                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  SectionHeader(
                                    title: 'Lịch sử biên nhận nội bộ (${payments.length})',
                                  ),
                                  const SizedBox(height: 8),
                                  ...payments.map(
                                    (pay) => Padding(
                                      padding: const EdgeInsets.only(bottom: 10),
                                      child: AppCard(
                                        padding: const EdgeInsets.all(14),
                                        child: Row(
                                          children: [
                                            Container(
                                              padding: const EdgeInsets.all(8),
                                              decoration: BoxDecoration(
                                                color: AppColors.success.withAlpha(24),
                                                borderRadius: BorderRadius.circular(10),
                                              ),
                                              child: const Icon(
                                                Icons.receipt_long_outlined,
                                                color: AppColors.success,
                                                size: 20,
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    currencyFormat.format(pay.amount),
                                                    style: const TextStyle(
                                                      fontWeight: FontWeight.bold,
                                                      fontSize: 15,
                                                      color: AppColors.success,
                                                    ),
                                                  ),
                                                  Text(
                                                    '${DateFormat('dd/MM/yyyy').format(pay.paymentDate)}'
                                                    '${pay.paymentMethodName != null ? ' • ${pay.paymentMethodName}' : ''}'
                                                    ' • ${pay.status.labelVi}',
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      color: context.textSecondary,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              );
                            },
                            loading: () => const SizedBox.shrink(),
                            error: (_, __) => const SizedBox.shrink(),
                          );
                        },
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
    final qrBoundaryKey = GlobalKey();
    var isSharing = false;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          Future<void> shareQrImage() async {
            if (isSharing || payload == null) return;
            setSheetState(() => isSharing = true);
            final messenger = ScaffoldMessenger.of(context);
            try {
              final boundary =
                  qrBoundaryKey.currentContext?.findRenderObject()
                      as RenderRepaintBoundary?;
              if (boundary == null) {
                throw Exception('Không thể chụp ảnh mã QR');
              }
              final image = await boundary.toImage(pixelRatio: 3.0);
              final byteData = await image.toByteData(
                format: ui.ImageByteFormat.png,
              );
              if (byteData == null) {
                throw Exception('Không thể xuất ảnh PNG');
              }
              final tempDir = await getTemporaryDirectory();
              final safeInvoice = invoice.invoiceNumber.replaceAll(
                RegExp(r'[^a-zA-Z0-9_-]'),
                '_',
              );
              final file = File('${tempDir.path}/vietqr_$safeInvoice.png');
              await file.writeAsBytes(
                byteData.buffer.asUint8List(),
                flush: true,
              );
              await Share.shareXFiles(
                [XFile(file.path)],
                text: 'Mã VietQR đóng học phí BH-EDU ($memo)',
              );
            } catch (e) {
              messenger.showSnackBar(
                SnackBar(content: Text('Không thể chia sẻ ảnh VietQR: $e')),
              );
            } finally {
              if (ctx.mounted) {
                setSheetState(() => isSharing = false);
              }
            }
          }

          return Padding(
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
                  style: Theme.of(ctx).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '${invoice.invoiceNumber}${invoice.className != null ? ' • Lớp ${invoice.className}' : ''}',
                  style: TextStyle(fontSize: 12, color: context.textSecondary),
                ),
                const SizedBox(height: 16),
                if (payload != null)
                  RepaintBoundary(
                    key: qrBoundaryKey,
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: Colors.grey.shade300),
                      ),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text(
                            'BH-EDU • VietQR',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFFB45309),
                            ),
                          ),
                          const SizedBox(height: 6),
                          QrImageView(
                            data: payload,
                            version: QrVersions.auto,
                            size: 205,
                            backgroundColor: Colors.white,
                          ),
                          const SizedBox(height: 6),
                          Text(
                            currencyFormat.format(invoice.remainingAmount),
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF047857),
                            ),
                          ),
                          if (bankInfo.isConfigured) ...[
                            const SizedBox(height: 2),
                            Text(
                              '${bankInfo.bankName} • ${bankInfo.accountNumber}',
                              style: const TextStyle(
                                fontSize: 11,
                                color: Colors.black87,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            Text(
                              memo,
                              style: const TextStyle(
                                fontSize: 10,
                                color: Colors.black54,
                              ),
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ],
                      ),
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
                const SizedBox(height: 14),
                if (payload != null)
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: isSharing ? null : shareQrImage,
                      icon: isSharing
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.share_outlined, size: 18),
                      label: Text(
                        isSharing
                            ? 'Đang tạo ảnh VietQR...'
                            : 'Lưu / Chia sẻ ảnh VietQR',
                      ),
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
                    _CopyRow(
                      label: 'Chủ tài khoản',
                      value: bankInfo.accountHolder,
                    ),
                  _CopyRow(label: 'Nội dung CK', value: memo, canCopy: true),
                ],
                const SizedBox(height: 10),
                Text(
                  'Phiếu báo học phí nội bộ • Không thay thế hóa đơn điện tử (HĐĐT).',
                  style: TextStyle(fontSize: 11, color: context.textSecondary),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          );
        },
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
            totalDebt > 0 ? 'CÒN CẦN ĐÓNG ($unpaidCount PHIẾU)' : 'ĐÃ HOÀN THÀNH HỌC PHÍ',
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
            style: TextStyle(fontSize: 11, color: context.textSecondary),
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
                      style: TextStyle(fontSize: 12, color: context.textSecondary),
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
              style: TextStyle(fontSize: 12, color: context.textSecondary),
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
