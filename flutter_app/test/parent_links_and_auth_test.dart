import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/data/models/finance_models.dart';
import 'package:bh_edu/data/repositories/auth_repository.dart';

void main() {
  group('ParentLinkModel', () {
    test('parses approved, pending, and rejected links accurately', () {
      final approved = ParentLinkModel.fromJson({
        'id': 'link-1',
        'student_id': 'stu-1',
        'relationship': 'mother',
        'status': 'approved',
        'student': {'full_name': 'Nguyễn Minh A', 'student_code': 'HS20260001'},
      });
      expect(approved.isApproved, isTrue);
      expect(approved.isPending, isFalse);
      expect(approved.relationshipLabelVi, 'Mẹ');
      expect(approved.toLinkedChild().fullName, 'Nguyễn Minh A');

      final pending = ParentLinkModel.fromJson({
        'id': 'link-2',
        'student_id': 'stu-2',
        'relationship': 'parent',
        'status': 'pending',
        'student': [
          {'full_name': 'Trần Bé B', 'student_code': 'HS20260002'}
        ],
      });
      expect(pending.isPending, isTrue);
      expect(pending.relationshipLabelVi, 'Bố/Mẹ');
      expect(pending.studentCode, 'HS20260002');

      final rejected = ParentLinkModel.fromJson({
        'id': 'link-3',
        'student_id': 'stu-3',
        'relationship': 'grandparent',
        'status': 'rejected',
        'rejection_reason': 'Sai số điện thoại xác minh',
        'student': {'full_name': 'Lê C', 'student_code': 'HS20260003'},
      });
      expect(rejected.isRejected, isTrue);
      expect(rejected.relationshipLabelVi, 'Ông/Bà');
      expect(rejected.displayReason, 'Sai số điện thoại xác minh');
    });
  });

  group('AuthRepository.fallbackLoginEmail', () {
    test('normalizes offline fallbacks without broken parent domain guess', () {
      expect(AuthRepository.fallbackLoginEmail('Parent@Gmail.com'), 'parent@gmail.com');
      expect(AuthRepository.fallbackLoginEmail('HS2026001'), 'hs2026001@student.bhedu.vn');
      expect(AuthRepository.fallbackLoginEmail('0912345678'), '0912345678@bhedu.vn');
    });
  });
}
