import 'dart:developer' as developer;
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/services/web_api_client.dart';
import '../models/finance_models.dart';

class FinanceRepository {
  final SupabaseClient _supabase = Supabase.instance.client;
  final WebApiClient _webApi;
  CenterBankInfo? _cachedBankInfo;

  FinanceRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get student account balance for current academic year
  Future<StudentAccountModel?> getStudentAccount(String studentId) async {
    try {
      final response = await _supabase
          .from('student_accounts')
          .select()
          .eq('student_id', studentId)
          .maybeSingle();

      if (response == null) return null;
      return StudentAccountModel.fromJson(response);
    } catch (e) {
      developer.log('Error fetching student account: $e', name: 'FinanceRepository');
      return null;
    }
  }

  /// Get non-cancelled invoices for a student via Web API (/api/parent/child/:id/invoices).
  /// Falls back to direct query WITHOUT broken `classes(name)` join when a student views own fees (HTTP 403).
  Future<List<InvoiceModel>> getInvoices(String studentId) async {
    try {
      final json = await _webApi.getJson('/api/parent/child/$studentId/invoices');
      final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;

      final bankMap = data['bankInfo'];
      if (bankMap is Map<String, dynamic>) {
        _cachedBankInfo = CenterBankInfo(
          bankName: (bankMap['bankName'] as String?) ?? '',
          bankBranch: (bankMap['bankBranch'] as String?) ?? '',
          accountNumber: (bankMap['accountNumber'] as String?) ?? '',
          accountHolder: (bankMap['accountHolder'] as String?) ?? '',
        );
      }

      final rawInvoices = data['invoices'];
      if (rawInvoices is List) {
        return rawInvoices
            .whereType<Map<String, dynamic>>()
            .map((item) => InvoiceModel.fromJson({...item, 'student_id': item['student_id'] ?? studentId}))
            .where((inv) => inv.status != InvoiceStatus.cancelled)
            .toList();
      }
      return const [];
    } on WebApiException catch (e) {
      if (e.statusCode != 403 && e.statusCode != 401) {
        developer.log('Error fetching parent invoices API: $e', name: 'FinanceRepository');
        rethrow;
      }
    } catch (e) {
      developer.log('Parent invoices API fallback: $e', name: 'FinanceRepository');
    }

    // Student self-view fallback (explicit columns, NO nonexistent `classes(name)` FK)
    try {
      final response = await _supabase
          .from('invoices')
          .select(
            'id, invoice_number, student_id, issue_date, due_date, total_amount, paid_amount, status, notes, invoice_items(id, description, total_price)',
          )
          .eq('student_id', studentId)
          .neq('status', 'cancelled')
          .order('issue_date', ascending: false);

      return (response as List)
          .map((json) => InvoiceModel.fromJson(json as Map<String, dynamic>))
          .where((inv) => inv.status != InvoiceStatus.cancelled)
          .toList();
    } catch (e) {
      developer.log('Error fetching student invoices: $e', name: 'FinanceRepository');
      return const [];
    }
  }

  /// Get payment history for a student (returns empty safely on RLS error)
  Future<List<PaymentModel>> getPayments(String studentId) async {
    try {
      final response = await _supabase
          .from('payments')
          .select('*, payment_methods(name)')
          .eq('student_id', studentId)
          .order('payment_date', ascending: false);

      return (response as List)
          .map((json) => PaymentModel.fromJson(json as Map<String, dynamic>))
          .toList();
    } catch (e) {
      developer.log('Error fetching payments: $e', name: 'FinanceRepository');
      return const [];
    }
  }

  /// Get upcoming unpaid fees (pending, partial, overdue; excludes cancelled)
  Future<List<InvoiceModel>> getUpcomingFees(String studentId) async {
    final invoices = await getInvoices(studentId);
    return invoices
        .where(
          (inv) =>
              inv.status == InvoiceStatus.pending ||
              inv.status == InvoiceStatus.partial ||
              inv.status == InvoiceStatus.overdue,
        )
        .toList()
      ..sort((a, b) => a.dueDate.compareTo(b.dueDate));
  }

  /// Get center bank settings for VietQR generation (cached from parent invoices or Web API)
  Future<CenterBankInfo> getCenterBankInfo() async {
    if (_cachedBankInfo != null && _cachedBankInfo!.isConfigured) {
      return _cachedBankInfo!;
    }
    try {
      final json = await _webApi.getJson('/api/admin/finance/bank-settings');
      final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
      final info = CenterBankInfo(
        bankName: (data['bank_name'] ?? data['bankName'] ?? '').toString().trim(),
        bankBranch: (data['bank_branch'] ?? data['bankBranch'] ?? '').toString().trim(),
        accountNumber: (data['bank_account_number'] ?? data['accountNumber'] ?? '').toString().trim(),
        accountHolder: (data['bank_account_holder'] ?? data['accountHolder'] ?? '').toString().trim(),
      );
      if (info.isConfigured) _cachedBankInfo = info;
      return info;
    } catch (e) {
      developer.log('Bank settings unavailable: $e', name: 'FinanceRepository');
      return _cachedBankInfo ?? const CenterBankInfo(bankName: '', accountNumber: '', accountHolder: '');
    }
  }

  /// Get all parent-student links (approved, pending, rejected, revoked) via Web API (/api/parent/links)
  Future<List<ParentLinkModel>> getAllParentLinks() async {
    try {
      final json = await _webApi.getJson(
        '/api/parent/links',
        queryParameters: {'page': '1', 'limit': '50'},
      );
      final raw = json['data'] is List ? json['data'] as List : (json['links'] as List? ?? const []);
      return raw
          .whereType<Map<String, dynamic>>()
          .map(ParentLinkModel.fromJson)
          .where((link) => link.studentId.isNotEmpty)
          .toList();
    } catch (e) {
      developer.log('Error fetching parent links: $e', name: 'FinanceRepository');
      return const [];
    }
  }

  /// Get approved linked children for a parent via Web API (/api/parent/links)
  Future<List<LinkedChildModel>> getApprovedChildren(String parentProfileId) async {
    final links = await getAllParentLinks();
    return links.where((l) => l.isApproved).map((l) => l.toLinkedChild()).toList();
  }

  /// Look up a student by official student code for parent self-linking
  Future<Map<String, dynamic>> lookupStudentByCode(String studentCode) async {
    final normalized = studentCode.trim().toUpperCase();
    final json = await _webApi.postJson(
      '/api/auth/student-lookup',
      body: {'student_code': normalized},
    );
    final data = json['data'] is Map<String, dynamic> ? json['data'] as Map<String, dynamic> : json;
    if ((data['id'] as String?)?.isNotEmpty != true) {
      throw const WebApiException(404, 'Không tìm thấy học sinh với mã đã nhập.');
    }
    return data;
  }

  /// Submit a parent-student link request
  Future<void> requestParentLink({
    required String studentId,
    required String relationship,
  }) async {
    await _webApi.postJson(
      '/api/parent/links',
      body: {
        'student_id': studentId,
        'relationship': relationship,
      },
    );
  }
}
