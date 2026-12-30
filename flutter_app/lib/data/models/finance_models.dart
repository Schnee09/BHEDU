
/// Student Account Model
class StudentAccountModel {
  final String id;
  final String studentId;
  final String academicYearId;
  final double balance;
  final double totalFees;
  final double totalPaid;
  final String status;
  final String? notes;
  final DateTime createdAt;
  final DateTime updatedAt;

  StudentAccountModel({
    required this.id,
    required this.studentId,
    required this.academicYearId,
    required this.balance,
    required this.totalFees,
    required this.totalPaid,
    required this.status,
    this.notes,
    required this.createdAt,
    required this.updatedAt,
  });

  factory StudentAccountModel.fromJson(Map<String, dynamic> json) {
    return StudentAccountModel(
      id: json['id'],
      studentId: json['student_id'],
      academicYearId: json['academic_year_id'],
      balance: (json['balance'] ?? 0).toDouble(),
      totalFees: (json['total_fees'] ?? 0).toDouble(),
      totalPaid: (json['total_paid'] ?? 0).toDouble(),
      status: json['status'] ?? 'active',
      notes: json['notes'],
      createdAt: DateTime.parse(json['created_at']),
      updatedAt: DateTime.parse(json['updated_at']),
    );
  }
}

/// Invoice Status Enum
enum InvoiceStatus {
  draft('draft', 'Nháp'),
  pending('pending', 'Chờ thanh toán'),
  partial('partial', 'Thanh toán một phần'),
  paid('paid', 'Đã thanh toán'),
  overdue('overdue', 'Quá hạn'),
  cancelled('cancelled', 'Đã hủy');

  const InvoiceStatus(this.value, this.labelVi);
  final String value;
  final String labelVi;

  static InvoiceStatus fromString(String status) {
    return InvoiceStatus.values.firstWhere(
      (s) => s.value == status.toLowerCase(),
      orElse: () => InvoiceStatus.pending,
    );
  }
}

/// Invoice Model
class InvoiceModel {
  final String id;
  final String invoiceNumber;
  final String studentId;
  final String? studentAccountId;
  final String? academicYearId;
  final String? classId;
  final String? className;
  final DateTime issueDate;
  final DateTime dueDate;
  final double totalAmount;
  final double paidAmount;
  final InvoiceStatus status;
  final String? notes;
  final List<InvoiceItemModel>? items;

  double get remainingAmount =>
      (totalAmount - paidAmount) > 0 ? (totalAmount - paidAmount) : 0;

  bool get isPayable =>
      status != InvoiceStatus.paid &&
      status != InvoiceStatus.cancelled &&
      remainingAmount > 0;

  InvoiceModel({
    required this.id,
    required this.invoiceNumber,
    required this.studentId,
    this.studentAccountId,
    this.academicYearId,
    this.classId,
    this.className,
    required this.issueDate,
    required this.dueDate,
    required this.totalAmount,
    required this.paidAmount,
    required this.status,
    this.notes,
    this.items,
  });

  factory InvoiceModel.fromJson(Map<String, dynamic> json) {
    String? resolvedClassName;
    final classesRaw = json['classes'];
    if (classesRaw is Map<String, dynamic>) {
      resolvedClassName = classesRaw['name'] as String?;
    } else if (classesRaw is List && classesRaw.isNotEmpty) {
      final first = classesRaw.first;
      if (first is Map<String, dynamic>) {
        resolvedClassName = first['name'] as String?;
      }
    }

    final rawItems = json['items'] ?? json['invoice_items'];
    return InvoiceModel(
      id: (json['id'] as String?) ?? '',
      invoiceNumber: json['invoice_number'] as String? ?? '',
      studentId: json['student_id'] as String? ?? '',
      studentAccountId: json['student_account_id'] as String?,
      academicYearId: json['academic_year_id'] as String?,
      classId: json['class_id'] as String?,
      className: resolvedClassName,
      issueDate: DateTime.tryParse(json['issue_date'] as String? ?? '') ?? DateTime.now(),
      dueDate: DateTime.tryParse(json['due_date'] as String? ?? '') ?? DateTime.now(),
      totalAmount: ((json['total_amount'] ?? 0) as num).toDouble(),
      paidAmount: ((json['paid_amount'] ?? 0) as num).toDouble(),
      status: InvoiceStatus.fromString(json['status'] as String? ?? 'pending'),
      notes: json['notes'] as String?,
      items: rawItems is List
          ? rawItems
              .whereType<Map<String, dynamic>>()
              .map((i) => InvoiceItemModel.fromJson(i))
              .toList()
          : null,
    );
  }
}

/// Center Bank Info for VietQR
class CenterBankInfo {
  final String bankName;
  final String bankBranch;
  final String accountNumber;
  final String accountHolder;

  const CenterBankInfo({
    required this.bankName,
    this.bankBranch = '',
    required this.accountNumber,
    required this.accountHolder,
  });

  bool get isConfigured => bankName.trim().isNotEmpty && accountNumber.trim().isNotEmpty;
}

/// Linked Child Model for Parent Portal
class LinkedChildModel {
  final String studentId;
  final String fullName;
  final String? studentCode;
  final String relationship;

  const LinkedChildModel({
    required this.studentId,
    required this.fullName,
    this.studentCode,
    this.relationship = 'Phụ huynh',
  });
}

/// Parent-Student Link Model (all statuses: approved, pending, rejected, revoked)
class ParentLinkModel {
  final String id;
  final String studentId;
  final String fullName;
  final String? studentCode;
  final String relationship;
  final String status;
  final String? notes;
  final String? rejectionReason;
  final DateTime? createdAt;

  const ParentLinkModel({
    required this.id,
    required this.studentId,
    required this.fullName,
    this.studentCode,
    this.relationship = 'parent',
    this.status = 'pending',
    this.notes,
    this.rejectionReason,
    this.createdAt,
  });

  bool get isApproved => status == 'approved';
  bool get isPending => status == 'pending';
  bool get isRejected => status == 'rejected';

  String get displayReason {
    final reason = (rejectionReason ?? notes ?? '').trim();
    return reason;
  }

  String get relationshipLabelVi {
    switch (relationship.toLowerCase()) {
      case 'father':
        return 'Bố';
      case 'mother':
        return 'Mẹ';
      case 'parent':
        return 'Bố/Mẹ';
      case 'guardian':
        return 'Người giám hộ';
      case 'grandparent':
        return 'Ông/Bà';
      case 'other':
        return 'Khác';
      default:
        return relationship;
    }
  }

  factory ParentLinkModel.fromJson(Map<String, dynamic> json) {
    final rawStudent = json['student'];
    Map<String, dynamic>? studentMap;
    if (rawStudent is Map<String, dynamic>) {
      studentMap = rawStudent;
    } else if (rawStudent is List &&
        rawStudent.isNotEmpty &&
        rawStudent.first is Map<String, dynamic>) {
      studentMap = rawStudent.first as Map<String, dynamic>;
    }
    return ParentLinkModel(
      id: (json['id'] as String?) ?? '',
      studentId: (json['student_id'] as String?) ?? '',
      fullName: (studentMap?['full_name'] ?? json['student_name'] ?? 'Học sinh').toString(),
      studentCode: studentMap?['student_code'] as String?,
      relationship: (json['relationship'] as String?) ?? 'parent',
      status: ((json['status'] as String?) ?? 'pending').toLowerCase(),
      notes: json['notes'] as String?,
      rejectionReason: json['rejection_reason'] as String?,
      createdAt: json['created_at'] is String
          ? DateTime.tryParse(json['created_at'] as String)
          : null,
    );
  }

  LinkedChildModel toLinkedChild() => LinkedChildModel(
        studentId: studentId,
        fullName: fullName,
        studentCode: studentCode,
        relationship: relationshipLabelVi,
      );
}

/// Invoice Item Model
class InvoiceItemModel {
  final String id;
  final String invoiceId;
  final String? feeTypeId;
  final String description;
  final int quantity;
  final double unitPrice;
  final double totalPrice;

  InvoiceItemModel({
    required this.id,
    required this.invoiceId,
    this.feeTypeId,
    required this.description,
    required this.quantity,
    required this.unitPrice,
    required this.totalPrice,
  });

  factory InvoiceItemModel.fromJson(Map<String, dynamic> json) {
    final rawTotal = json['total_price'] ?? json['amount'] ?? 0;
    return InvoiceItemModel(
      id: (json['id'] as String?) ?? '',
      invoiceId: (json['invoice_id'] as String?) ?? '',
      feeTypeId: json['fee_type_id'] as String?,
      description: (json['description'] as String?) ?? '',
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      unitPrice: ((json['unit_price'] ?? rawTotal) as num).toDouble(),
      totalPrice: (rawTotal as num).toDouble(),
    );
  }
}

/// Payment Status Enum
enum PaymentStatus {
  pending('pending', 'Chờ xử lý'),
  received('received', 'Đã thu'),
  verified('verified', 'Đã xác minh'),
  refunded('refunded', 'Đã hoàn tiền'),
  cancelled('cancelled', 'Đã hủy');

  const PaymentStatus(this.value, this.labelVi);
  final String value;
  final String labelVi;

  static PaymentStatus fromString(String status) {
    return PaymentStatus.values.firstWhere(
      (s) => s.value == status.toLowerCase(),
      orElse: () => PaymentStatus.received,
    );
  }
}

/// Payment Model
class PaymentModel {
  final String id;
  final String studentId;
  final String? invoiceId;
  final String? paymentMethodId;
  final double amount;
  final String? referenceNumber;
  final DateTime paymentDate;
  final String? receivedBy;
  final String? notes;
  final PaymentStatus status;
  final String? paymentMethodName; // Joined from payment_methods

  PaymentModel({
    required this.id,
    required this.studentId,
    this.invoiceId,
    this.paymentMethodId,
    required this.amount,
    this.referenceNumber,
    required this.paymentDate,
    this.receivedBy,
    this.notes,
    required this.status,
    this.paymentMethodName,
  });

  factory PaymentModel.fromJson(Map<String, dynamic> json) {
    return PaymentModel(
      id: json['id'],
      studentId: json['student_id'],
      invoiceId: json['invoice_id'],
      paymentMethodId: json['payment_method_id'],
      amount: (json['amount'] ?? 0).toDouble(),
      referenceNumber: json['reference_number'],
      paymentDate: DateTime.parse(json['payment_date']),
      receivedBy: json['received_by'],
      notes: json['notes'],
      status: PaymentStatus.fromString(json['status']),
      paymentMethodName: json['payment_methods'] != null ? json['payment_methods']['name'] : null,
    );
  }
}
