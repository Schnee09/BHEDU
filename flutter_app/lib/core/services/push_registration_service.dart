/// Push Notification Registration Service (Firebase Cloud Messaging)
/// Gracefully falls back when google-services.json / GoogleService-Info.plist are absent.
library;

import 'dart:async';
import 'dart:io';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../data/models/notification_model.dart';
import 'app_update_service.dart';
import 'web_api_client.dart';

const String _kPushEnabledPrefKey = 'push_notifications_enabled';

bool _isFirebaseInitialized = false;

/// Whether Firebase has been initialized successfully for FCM push notifications.
bool get isFirebaseInitialized => _isFirebaseInitialized;

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
  } catch (e) {
    debugPrint('FCM background init skipped: $e');
  }
}

/// Initializes Firebase when native config files are present.
/// Returns false cleanly in test environments or secret-less builds.
Future<bool> initFirebaseIfAvailable() async {
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    _isFirebaseInitialized = true;
    return true;
  } catch (e) {
    _isFirebaseInitialized = false;
    debugPrint('Firebase unavailable, continuing with in-app notifications: $e');
    return false;
  }
}

/// Resolves an FCM notification data map into a valid Flutter route.
String? resolvePushMessageRoute(Map<String, dynamic> data) {
  return resolveNotificationRouteFromFields(
    link: data['link']?.toString(),
    category: data['category']?.toString(),
  );
}

class PushRegistrationState {
  final bool enabled;
  final bool fcmReady;
  final bool permissionGranted;
  final String? currentToken;
  final String? lastSyncStatus;

  const PushRegistrationState({
    this.enabled = true,
    this.fcmReady = false,
    this.permissionGranted = false,
    this.currentToken,
    this.lastSyncStatus,
  });

  PushRegistrationState copyWith({
    bool? enabled,
    bool? fcmReady,
    bool? permissionGranted,
    String? currentToken,
    bool clearCurrentToken = false,
    String? lastSyncStatus,
  }) {
    return PushRegistrationState(
      enabled: enabled ?? this.enabled,
      fcmReady: fcmReady ?? this.fcmReady,
      permissionGranted: permissionGranted ?? this.permissionGranted,
      currentToken: clearCurrentToken
          ? null
          : (currentToken ?? this.currentToken),
      lastSyncStatus: lastSyncStatus ?? this.lastSyncStatus,
    );
  }
}

class PushRegistrationNotifier extends StateNotifier<PushRegistrationState> {
  final WebApiClient _webApi;
  StreamSubscription<String>? _tokenRefreshSub;
  String? _activeUserId;

  PushRegistrationNotifier({WebApiClient? webApi})
    : _webApi = webApi ?? const WebApiClient(),
      super(PushRegistrationState(fcmReady: isFirebaseInitialized)) {
    _loadPreference();
  }

  @override
  void dispose() {
    _tokenRefreshSub?.cancel();
    super.dispose();
  }

  String get _platformName {
    if (kIsWeb) return 'web';
    if (Platform.isIOS) return 'ios';
    return 'android';
  }

  Future<void> _loadPreference() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final enabled = prefs.getBool(_kPushEnabledPrefKey) ?? true;
      state = state.copyWith(enabled: enabled, fcmReady: isFirebaseInitialized);
    } catch (_) {
      // Keep default true if preferences are unavailable
    }
  }

  Future<void> setEnabled(bool value) async {
    state = state.copyWith(enabled: value, fcmReady: isFirebaseInitialized);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_kPushEnabledPrefKey, value);
    } catch (_) {}

    if (!value) {
      await _tokenRefreshSub?.cancel();
      _tokenRefreshSub = null;
      await unregisterDeviceToken(token: state.currentToken);
      state = state.copyWith(clearCurrentToken: true);
    } else if (_activeUserId != null && isFirebaseInitialized) {
      await syncWithAuth(_activeUserId);
    }
  }

  /// Syncs FCM permissions and device token registration with the signed-in user.
  Future<void> syncWithAuth(String? userId) async {
    if (userId == null || userId.isEmpty) {
      _activeUserId = null;
      await _tokenRefreshSub?.cancel();
      _tokenRefreshSub = null;
      final previousToken = state.currentToken;
      if (previousToken != null && previousToken.isNotEmpty) {
        await unregisterDeviceToken(token: previousToken);
      }
      state = state.copyWith(clearCurrentToken: true);
      return;
    }

    _activeUserId = userId;
    state = state.copyWith(fcmReady: isFirebaseInitialized);
    if (!state.enabled || !isFirebaseInitialized) return;

    try {
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );
      final granted =
          settings.authorizationStatus == AuthorizationStatus.authorized ||
          settings.authorizationStatus == AuthorizationStatus.provisional;
      state = state.copyWith(permissionGranted: granted);
      if (!granted) {
        state = state.copyWith(lastSyncStatus: 'permission_denied');
        return;
      }

      await messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      final token = await messaging.getToken();
      if (token != null && token.trim().isNotEmpty) {
        state = state.copyWith(currentToken: token.trim());
        await registerDeviceToken(token: token.trim());
      }

      await _tokenRefreshSub?.cancel();
      _tokenRefreshSub = messaging.onTokenRefresh.listen((newToken) async {
        if (!state.enabled || _activeUserId == null) return;
        final trimmed = newToken.trim();
        if (trimmed.isEmpty) return;
        state = state.copyWith(currentToken: trimmed);
        await registerDeviceToken(token: trimmed);
      });
    } catch (e) {
      debugPrint('FCM sync skipped: $e');
      state = state.copyWith(lastSyncStatus: 'error');
    }
  }

  /// Registers a device push token with the Web API.
  /// Safe to call even before the user_device_tokens migration is applied.
  Future<bool> registerDeviceToken({
    required String token,
    String? deviceName,
  }) async {
    if (!state.enabled || token.trim().isEmpty) return false;
    try {
      final res = await _webApi.postJson(
        '/api/notifications/device-token',
        body: {
          'token': token.trim(),
          'platform': _platformName,
          if (deviceName != null && deviceName.trim().isNotEmpty)
            'device_name': deviceName.trim(),
          'app_version': kCurrentAppVersion,
        },
      );
      final pendingMigration = res['pendingMigration'] == true;
      final registered = res['registered'] == true;
      state = state.copyWith(
        lastSyncStatus: pendingMigration
            ? 'pending_migration'
            : (registered ? 'registered' : 'skipped'),
      );
      return registered;
    } catch (e) {
      debugPrint('Push token registration skipped: $e');
      state = state.copyWith(lastSyncStatus: 'error');
      return false;
    }
  }

  /// Deactivates the device push token (e.g. on logout or disabling push).
  Future<void> unregisterDeviceToken({String? token}) async {
    try {
      await _webApi.deleteJson(
        '/api/notifications/device-token',
        body: token != null && token.trim().isNotEmpty
            ? {'token': token.trim()}
            : null,
      );
      state = state.copyWith(lastSyncStatus: 'unregistered');
    } catch (e) {
      debugPrint('Push token unregistration skipped: $e');
    }
  }
}

final pushRegistrationProvider =
    StateNotifierProvider<PushRegistrationNotifier, PushRegistrationState>((
      ref,
    ) {
      return PushRegistrationNotifier(webApi: ref.read(webApiClientProvider));
    });
