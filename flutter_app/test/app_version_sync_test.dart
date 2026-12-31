import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:bh_edu/core/services/app_update_service.dart';

void main() {
  test('kCurrentAppVersion stays in sync with pubspec.yaml', () {
    final file = File('pubspec.yaml').existsSync()
        ? File('pubspec.yaml')
        : File('flutter_app/pubspec.yaml');
    final content = file.readAsStringSync();
    final match = RegExp(r'^version:\s*([^\s+]+)', multiLine: true).firstMatch(content);
    expect(match, isNotNull, reason: 'pubspec.yaml must declare a version');
    final pubspecVersion = match!.group(1)!;

    expect(kCurrentAppVersion, pubspecVersion);
    expect(isNewerVersion('app-v$kCurrentAppVersion', kCurrentAppVersion), isFalse);
    expect(isNewerVersion('app-v9.9.9', kCurrentAppVersion), isTrue);
  });
}
