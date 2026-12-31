import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/data/models/profile_model.dart';

void main() {
  group('ProfileModel photo_url & personal_email', () {
    test('reads photo_url from /api/profile and personal_email', () {
      final profile = ProfileModel.fromJson({
        'id': 'p1',
        'full_name': 'Nguyễn Văn A',
        'email': 'a@bhedu.vn',
        'personal_email': 'personal@gmail.com',
        'photo_url': 'https://cdn.example.com/avatar.png',
        'address': '123 Lê Lợi',
        'role': 'student',
      });

      expect(profile.avatarUrl, 'https://cdn.example.com/avatar.png');
      expect(profile.personalEmail, 'personal@gmail.com');
      expect(profile.address, '123 Lê Lợi');

      final serialized = profile.toJson();
      expect(serialized['photo_url'], 'https://cdn.example.com/avatar.png');
      expect(serialized['avatar_url'], 'https://cdn.example.com/avatar.png');
      expect(serialized['personal_email'], 'personal@gmail.com');
    });

    test('falls back to avatar_url when photo_url is absent', () {
      final profile = ProfileModel.fromJson({
        'id': 'p2',
        'full_name': 'Trần Thị B',
        'email': 'b@bhedu.vn',
        'avatar_url': 'https://cdn.example.com/legacy.jpg',
        'role': 'parent',
      });

      expect(profile.avatarUrl, 'https://cdn.example.com/legacy.jpg');
      expect(profile.personalEmail, isNull);
    });
  });
}
