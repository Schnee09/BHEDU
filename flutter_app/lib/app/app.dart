/// BH-EDU App Configuration
/// Cross-platform synchronized with web CustomizationContext
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/theme.dart';
import '../core/providers/customization_provider.dart';
import '../core/services/notification_service.dart';
import '../core/services/push_registration_service.dart';
import '../features/notifications/notifications_screen.dart';
import 'routes.dart';

class BHEduApp extends ConsumerStatefulWidget {
  const BHEduApp({super.key});

  @override
  ConsumerState<BHEduApp> createState() => _BHEduAppState();
}

class _BHEduAppState extends ConsumerState<BHEduApp>
    with WidgetsBindingObserver {
  final _messengerKey = GlobalKey<ScaffoldMessengerState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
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
      theme: dynamicLight,
      darkTheme: dynamicDark,
      themeMode: customization.themeMode,
      routerConfig: router,
    );
  }
}
