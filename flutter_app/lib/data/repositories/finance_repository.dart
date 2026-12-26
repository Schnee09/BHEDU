import 'dart:developer' as developer;
import 'package:supabase_flutter/supabase_flutter.dart';
import '../models/finance_models.dart';

class FinanceRepository {
  final SupabaseClient _supabase = Supabase.instance.client;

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
      rethrow;
    }
  }

  /// Get non-cancelled invoices for a student with class name for multi-class clarity
  Future<List<InvoiceModel>> getInvoices(String studentId) async {
    try {
      final response = await _supabase
          .from('invoices')
          .select('*, classes(name), invoice_items(*)')
          .eq('student_id', studentId)
          .neq('status', 'cancelled')
          .order('issue_date', ascending: false);

      return (response as List)
          .map((json) => InvoiceModel.fromJson(json as Map<String, dynamic>))
          .where((inv) => inv.status != InvoiceStatus.cancelled)
          .toList();
    } catch (e) {
      developer.log('Error fetching invoices: $e', name: 'FinanceRepository');
      rethrow;
    }
  }

  /// Get payment history for a student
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
      rethrow;
    }
  }

  /// Get upcoming unpaid fees (pending, partial, overdue; excludes cancelled)
  Future<List<InvoiceModel>> getUpcomingFees(String studentId) async {
    try {
      final response = await _supabase
          .from('invoices')
          .select('*, classes(name), invoice_items(*)')
          .eq('student_id', studentId)
          .inFilter('status', ['pending', 'partial', 'overdue'])
          .order('due_date', ascending: true);

      return (response as List)
          .map((json) => InvoiceModel.fromJson(json as Map<String, dynamic>))
          .toList();
    } catch (e) {
      developer.log('Error fetching upcoming fees: $e', name: 'FinanceRepository');
      rethrow;
    }
  }

  /// Get center bank settings for VietQR generation
  Future<CenterBankInfo> getCenterBankInfo() async {
    try {
      final rows = await _supabase
          .from('school_settings')
          .select('key, value')
          .inFilter('key', [
        'bank_name',
        'bank_branch',
        'bank_account_number',
        'bank_account_holder',
      ]);

      final map = <String, String>{};
      for (final row in (rows as List)) {
        final key = row['key'] as String?;
        final value = row['value'] as String?;
        if (key != null && value != null) {
          map[key] = value.trim();
        }
      }

      return CenterBankInfo(
        bankName: map['bank_name'] ?? '',
        bankBranch: map['bank_branch'] ?? '',
        accountNumber: map['bank_account_number'] ?? '',
        accountHolder: map['bank_account_holder'] ?? '',
      );
    } catch (e) {
      developer.log('Error fetching bank info: $e', name: 'FinanceRepository');
      return const CenterBankInfo(bankName: '', accountNumber: '', accountHolder: '');
    }
  }

  /// Get approved linked children for a parent profile
  Future<List<LinkedChildModel>> getApprovedChildren(String parentProfileId) async {
    try {
      final rows = await _supabase
          .from('parent_student_links')
          .select(
            'student_id, relationship, student:profiles!parent_student_links_student_id_fkey(id, full_name, student_code)',
          )
          .eq('parent_id', parentProfileId)
          .eq('status', 'approved');

      final children = <LinkedChildModel>[];
      for (final row in (rows as List)) {
        final studentId = row['student_id'] as String?;
        if (studentId == null) continue;
        final rawStudent = row['student'];
        Map<String, dynamic>? studentMap;
        if (rawStudent is Map<String, dynamic>) {
          studentMap = rawStudent;
        } else if (rawStudent is List && rawStudent.isNotEmpty) {
          studentMap = rawStudent.first as Map<String, dynamic>?;
        }
        children.add(
          LinkedChildModel(
            studentId: studentId,
            fullName: (studentMap?['full_name'] as String?) ?? 'Học sinh',
            studentCode: studentMap?['student_code'] as String?,
            relationship: (row['relationship'] as String?) ?? 'Phụ huynh',
          ),
        );
      }
      return children;
    } catch (e) {
      developer.log('Error fetching linked children: $e', name: 'FinanceRepository');
      return [];
    }
  }
}
