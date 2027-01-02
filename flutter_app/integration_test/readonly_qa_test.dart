import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:integration_test/integration_test.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:bh_edu/main.dart' as app;
import 'package:bh_edu/shared/providers/auth_provider.dart';

const _adminEmail = String.fromEnvironment('QA_ADMIN_EMAIL');
const _parentEmail = String.fromEnvironment('QA_PARENT_EMAIL');
const _studentEmail = String.fromEnvironment('QA_STUDENT_EMAIL');
const _qaPass = String.fromEnvironment('QA_PASS');

final RegExp _errorPattern = RegExp(
  r'(PostgrestException|PGRST\d+|Exception:|SocketException|FormatException|'
  r'RenderFlex|Lỗi:|Không thể tải|HTTP 4\d\d|HTTP 5\d\d|status\s*[:=]\s*500)',
  caseSensitive: false,
);

Future<void> _pumpFrames(WidgetTester tester, {int seconds = 3}) async {
  final steps = seconds * 5;
  for (int i = 0; i < steps; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

List<String> _collectVisibleTexts(WidgetTester tester) {
  final texts = <String>[];
  for (final element in find.byType(Text).evaluate()) {
    final widget = element.widget as Text;
    final data = widget.data;
    if (data != null && data.trim().isNotEmpty) {
      texts.add(data.trim());
    }
  }
  for (final element in find.byType(RichText).evaluate()) {
    final widget = element.widget as RichText;
    final plain = widget.text.toPlainText().trim();
    if (plain.isNotEmpty) {
      texts.add(plain);
    }
  }
  return texts;
}

List<String> _findFlaggedTexts(List<String> texts) {
  final seen = <String>{};
  final flagged = <String>[];
  for (final t in texts) {
    if (_errorPattern.hasMatch(t) && seen.add(t)) {
      flagged.add(t.length > 160 ? '${t.substring(0, 160)}...' : t);
    }
  }
  return flagged;
}

GoRouter? _findRouter(WidgetTester tester) {
  final routerFinder = find.byType(Navigator);
  for (final element in routerFinder.evaluate()) {
    try {
      return GoRouter.of(element);
    } catch (_) {}
  }
  return null;
}

Future<void> _loginWith(
  WidgetTester tester, {
  required String email,
  required String password,
}) async {
  final fields = find.byType(TextFormField);
  expect(fields, findsAtLeastNWidgets(2), reason: 'Login screen should have 2 TextFormFields');

  await tester.enterText(fields.at(0), email);
  await tester.enterText(fields.at(1), password);
  await tester.pump(const Duration(milliseconds: 200));

  final loginButton = find.text('Đăng nhập');
  expect(loginButton, findsAtLeastNWidgets(1));
  await tester.tap(loginButton.last);
  await _pumpFrames(tester, seconds: 5);
}

Future<void> _signOutAndWaitLogin(WidgetTester tester) async {
  try {
    final scaffoldFinder = find.byType(Scaffold);
    if (scaffoldFinder.evaluate().isNotEmpty) {
      final ctx = scaffoldFinder.first.evaluate().first;
      await ProviderScope.containerOf(ctx, listen: false).read(authNotifierProvider.notifier).logout();
    } else {
      await Supabase.instance.client.auth.signOut();
    }
  } catch (e) {
    debugPrint('[QA] signOut warning: $e');
    try {
      await Supabase.instance.client.auth.signOut();
    } catch (_) {}
  }

  for (int i = 0; i < 30; i++) {
    await tester.pump(const Duration(milliseconds: 200));
    if (find.byType(TextFormField).evaluate().length >= 2) {
      break;
    }
  }
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('BH-EDU v1.5.9 read-only 3-role QA audit', (tester) async {
    assert(
      _adminEmail.isNotEmpty &&
          _parentEmail.isNotEmpty &&
          _studentEmail.isNotEmpty &&
          _qaPass.isNotEmpty,
      'Provide QA_ADMIN_EMAIL, QA_PARENT_EMAIL, QA_STUDENT_EMAIL, QA_PASS via --dart-define',
    );

    final capturedErrors = <String>[];
    final previousOnError = FlutterError.onError;
    FlutterError.onError = (FlutterErrorDetails details) {
      final msg = details.exceptionAsString();
      capturedErrors.add(msg);
      debugPrint('[QA][FLUTTER_ERROR] $msg');
    };

    final routeReport = <String>[];
    var failCount = 0;

    Future<List<String>> checkRoute(
      String label, {
      String? goPath,
      int waitSeconds = 3,
      List<String> mustContain = const [],
      List<String> mustNotContain = const [],
      Future<void> Function()? beforeCheck,
    }) async {
      final beforeErrCount = capturedErrors.length;
      if (goPath != null) {
        final router = _findRouter(tester);
        if (router == null) {
          failCount++;
          routeReport.add('FAIL | $label | GoRouter not found');
          debugPrint('[QA] ROUTE $label -> FAIL (no GoRouter)');
          return const [];
        }
        router.go(goPath);
      }
      await _pumpFrames(tester, seconds: waitSeconds);

      if (beforeCheck != null) {
        await beforeCheck();
      }

      final texts = _collectVisibleTexts(tester);
      final flagged = _findFlaggedTexts(texts);
      final newErrors = capturedErrors.sublist(beforeErrCount);

      final missing = mustContain.where((s) => !texts.any((t) => t.contains(s))).toList();
      final forbidden = mustNotContain.where((s) => texts.any((t) => t.contains(s))).toList();

      final ok = flagged.isEmpty && newErrors.isEmpty && missing.isEmpty && forbidden.isEmpty;
      if (!ok) failCount++;
      final notes = <String>[
        if (flagged.isNotEmpty) 'TEXT_ERR=${flagged.join(" ; ")}',
        if (newErrors.isNotEmpty) 'FLUTTER_ERR=${newErrors.length}',
        if (missing.isNotEmpty) 'MISSING=${missing.join(",")}',
        if (forbidden.isNotEmpty) 'FORBIDDEN=${forbidden.join(",")}',
      ];

      final line = '${ok ? "PASS" : "WARN"} | $label${notes.isNotEmpty ? " | ${notes.join(" | ")}" : ""}';
      routeReport.add(line);
      debugPrint('[QA] ROUTE $line');
      return texts;
    }

    try {
      await _signOutIfInitialized();
      app.main();
      await _pumpFrames(tester, seconds: 5);

      // ─── FLOW 1: ADMIN ─────────────────────────────────────────────
      debugPrint('[QA] === FLOW 1: ADMIN ===');
      await _loginWith(tester, email: _adminEmail, password: _qaPass);

      await checkRoute(
        'admin:/dashboard',
        goPath: '/dashboard',
        waitSeconds: 4,
        mustNotContain: const ['Có bản cập nhật mới'],
      );

      await checkRoute(
        'admin:/settings (version check)',
        goPath: '/settings',
        waitSeconds: 2,
        beforeCheck: () async {
          final listView = find.byType(ListView);
          if (listView.evaluate().isNotEmpty) {
            for (int i = 0; i < 6; i++) {
              await tester.drag(listView.first, const Offset(0, -600));
              await tester.pump(const Duration(milliseconds: 250));
              if (find.textContaining('1.5.9').evaluate().isNotEmpty) {
                break;
              }
            }
          }
        },
        mustContain: const ['1.5.9'],
        mustNotContain: const ['1.4.1'],
      );

      await checkRoute('admin:/profile', goPath: '/profile', waitSeconds: 3);

      // Students list -> tap first student -> verify 4 tabs
      await checkRoute('admin:/students', goPath: '/students', waitSeconds: 4);
      final hsFinder = find.textContaining('HS202');
      if (hsFinder.evaluate().isNotEmpty) {
        await tester.tap(hsFinder.first, warnIfMissed: false);
        await _pumpFrames(tester, seconds: 3);
        await checkRoute(
          'admin:/students/:id (tab Tổng quan)',
          waitSeconds: 2,
          mustContain: const ['Tổng quan', 'Điểm số', 'Điểm danh', 'Học phí'],
        );
        for (final tabLabel in const ['Điểm số', 'Điểm danh', 'Học phí']) {
          final tab = find.text(tabLabel);
          if (tab.evaluate().isNotEmpty) {
            await tester.tap(tab.first, warnIfMissed: false);
            await checkRoute('admin:/students/:id (tab $tabLabel)', waitSeconds: 3);
          }
        }
      }

      // Classes list -> tap first class
      await checkRoute('admin:/classes', goPath: '/classes', waitSeconds: 4);
      final classCard = find.textContaining('10T');
      final fallbackClassCard = find.textContaining('9T');
      final targetClass = classCard.evaluate().isNotEmpty
          ? classCard.first
          : (fallbackClassCard.evaluate().isNotEmpty ? fallbackClassCard.first : null);
      if (targetClass != null) {
        await tester.tap(targetClass, warnIfMissed: false);
        await checkRoute('admin:/classes/:id', waitSeconds: 3);
      }

      await checkRoute('admin:/attendance', goPath: '/attendance', waitSeconds: 3);
      await checkRoute('admin:/grades', goPath: '/grades', waitSeconds: 3);
      await checkRoute('admin:/finance', goPath: '/finance', waitSeconds: 4);
      for (final tabLabel in const ['Phiếu báo', 'Sổ thu']) {
        final tab = find.textContaining(tabLabel);
        if (tab.evaluate().isNotEmpty) {
          await tester.tap(tab.first, warnIfMissed: false);
          await checkRoute('admin:/finance (tab $tabLabel)', waitSeconds: 3);
        }
      }

      for (final p in const [
        '/timetable',
        '/tutoring',
        '/requests',
        '/users',
        '/notifications',
        '/more',
        '/reports',
        '/calendar',
        '/reception',
        '/tuition-matrix',
        '/system-health',
        '/announcements',
        '/audit',
      ]) {
        await checkRoute('admin:$p', goPath: p, waitSeconds: 3);
      }

      await _signOutAndWaitLogin(tester);

      // ─── FLOW 2: PARENT ────────────────────────────────────────────
      debugPrint('[QA] === FLOW 2: PARENT ===');
      await _loginWith(tester, email: _parentEmail, password: _qaPass);

      await checkRoute('parent:/dashboard', goPath: '/dashboard', waitSeconds: 4);
      await checkRoute('parent:/timetable', goPath: '/timetable', waitSeconds: 3);
      await checkRoute('parent:/attendance', goPath: '/attendance', waitSeconds: 3);
      await checkRoute('parent:/finance', goPath: '/finance', waitSeconds: 3);
      await checkRoute('parent:/requests', goPath: '/requests', waitSeconds: 3);
      await checkRoute('parent:/profile', goPath: '/profile', waitSeconds: 3);

      await _signOutAndWaitLogin(tester);

      // ─── FLOW 3: STUDENT ───────────────────────────────────────────
      debugPrint('[QA] === FLOW 3: STUDENT ===');
      await _loginWith(tester, email: _studentEmail, password: _qaPass);

      await checkRoute('student:/dashboard', goPath: '/dashboard', waitSeconds: 4);
      await checkRoute('student:/grades', goPath: '/grades', waitSeconds: 3);
      await checkRoute('student:/timetable', goPath: '/timetable', waitSeconds: 3);
      await checkRoute('student:/attendance', goPath: '/attendance', waitSeconds: 3);
      await checkRoute('student:/profile', goPath: '/profile', waitSeconds: 3);

      await _signOutAndWaitLogin(tester);
    } finally {
      FlutterError.onError = previousOnError;
      debugPrint('[QA_SUMMARY] === ROUTES (${routeReport.length}) | WARNS/FAILS=$failCount ===');
      for (final line in routeReport) {
        debugPrint('[QA_SUMMARY] $line');
      }
      debugPrint('[QA_SUMMARY] === TOTAL FLUTTER ERRORS: ${capturedErrors.length} ===');
      for (final err in capturedErrors.toSet()) {
        debugPrint('[QA_SUMMARY][ERR] $err');
      }
    }

    expect(capturedErrors, isEmpty, reason: 'Unexpected FlutterErrors/overflows detected');
  });
}

Future<void> _signOutIfInitialized() async {
  try {
    await Supabase.instance.client.auth.signOut();
  } catch (_) {}
}
