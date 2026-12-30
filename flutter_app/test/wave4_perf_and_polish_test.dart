import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/core/services/web_api_client.dart';
import 'package:bh_edu/data/models/finance_models.dart';

void main() {
  group('Wave 4 performance and polish helpers', () {
    test('WebApiClient reuses a single shared HttpClient instance', () {
      final first = WebApiClient.sharedClient;
      final second = WebApiClient.sharedClient;
      expect(identical(first, second), isTrue);
    });

    test('PaymentStatus provides Vietnamese labels for all statuses', () {
      expect(PaymentStatus.fromString('received').labelVi, 'Đã thu');
      expect(PaymentStatus.fromString('verified').labelVi, 'Đã xác minh');
      expect(PaymentStatus.fromString('pending').labelVi, 'Chờ xử lý');
      expect(PaymentStatus.fromString('cancelled').labelVi, 'Đã hủy');
    });
  });
}
