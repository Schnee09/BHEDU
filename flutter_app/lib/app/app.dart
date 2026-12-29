/// BH-EDU App Configuration
/// Cross-platform synchronized with web CustomizationContext
library;

import 'dart:async';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/theme.dart';
import '../core/providers/customization_provider.dart';
import '../core/services/notification_service.dart';
import '../core/services/push_registration_service.dart';
import '../features/notifications/notifications_screen.dart';
import '../shared/providers/auth_provider.dart';
import 'routes.dart';

class BHEduApp extends ConsumerStatefulWidget {
  const BHEduApp({super.key});

  @override
  ConsumerState<BHEduApp> createState() => _BHEduAppState();
}

class _BHEduAppState extends ConsumerState<BHEduApp>
    with WidgetsBindingObserver {
  final _messengerKey = GlobalKey<ScaffoldMessengerState>();
  StreamSubscription<RemoteMessage>? _fcmMessageSub;
  StreamSubscription<RemoteMessage>? _fcmOpenedSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final userId = ref.read(authNotifierProvider).value?.id;
      ref.read(pushRegistrationProvider.notifier).syncWithAuth(userId);
      _setupFcmListeners();
    });
  }

  void _setupFcmListeners() {
    if (!isFirebaseInitialized) return;
    final router = ref.read(routerProvider);

    _fcmMessageSub = FirebaseMessaging.onMessage.listen((message) {
      ref.read(notificationsProvider.notifier).refresh(silent: true);
      if (!ref.read(pushRegistrationProvider).enabled) return;

      final title = message.notification?.title ?? message.data['title']?.toString() ?? 'Thông báo mới';
      final body = (message.notification?.body ?? message.data['body']?.toString() ?? '').trim();
      final text = body.isNotEmpty ? '$title\n$body' : title;

      _messengerKey.currentState?.showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 5),
          content: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis),
          action: SnackBarAction(
            label: 'Xem',
            onPressed: () {
              final route = resolvePushMessageRoute(message.data);
              router.push(route ?? '/notifications');
            },
          ),
        ),
      );
    });

    _fcmOpenedSub = FirebaseMessaging.onMessageOpenedApp.listen((message) {
      final route = resolvePushMessageRoute(message.data);
      router.push(route ?? '/notifications');
    });

    FirebaseMessaging.instance.getInitialMessage().then((message) {
      if (message == null || !mounted) return;
      final route = resolvePushMessageRoute(message.data);
      router.push(route ?? '/notifications');
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _fcmMessageSub?.cancel();
    _fcmOpenedSub?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.read(notificationsProvider.notifier).refresh(silent: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final router = ref.watch(routerProvider);
    final customization = ref.watch(customizationProvider);

    ref.listen(authNotifierProvider, (prev, next) {
      final prevId = prev?.value?.id;
      final nextId = next.value?.id;
      if (prevId != nextId) {
        ref.read(pushRegistrationProvider.notifier).syncWithAuth(nextId);
      }
    });

    ref.listen<NotificationsState>(notificationsProvider, (prev, next) {
      final incoming = next.latestIncoming;
      if (incoming == null || incoming.id == prev?.latestIncoming?.id) {
        return;
      }

      ref.read(notificationsProvider.notifier).clearLatestIncoming();
      if (!ref.read(pushRegistrationProvider).enabled) return;

      final bodySnippet = (incoming.message ?? '').trim();
      final text = bodySnippet.isNotEmpty
          ? '${incoming.title}\n$bodySnippet'
          : incoming.title;

      _messengerKey.currentState?.showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 5),
          content: Text(text, maxLines: 2, overflow: TextOverflow.ellipsis),
          action: SnackBarAction(
            label: 'Xem',
            onPressed: () {
              ref.read(notificationsProvider.notifier).markAsRead(incoming.id);
              final route = resolveNotificationRoute(incoming);
              router.push(route ?? '/notifications');
            },
          ),
        ),
      );
    });

    final dynamicLight = AppTheme.dynamicLightTheme(customization);
    final dynamicDark = AppTheme.dynamicDarkTheme(customization);

    return MaterialApp.router(
      title: 'BH-EDU',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: _messengerKey,
      locale: const Locale('vi'),
      supportedLocales: const [Locale('vi'), Locale('en')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      theme: dynamicLight,
      darkTheme: dynamicDark,
      themeMode: customization.themeMode,
      routerConfig: router,
    );
  }
}
