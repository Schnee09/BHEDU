/// Push Notification Registration Foundation
/// Ready to plug in firebase_messaging once google-services.json / GoogleService-Info.plist are added.
library;

import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'app_update_service.dart';
import 'web_api_client.dart';

const String _kPushEnabledPrefKey = 'push_notifications_enabled';

class PushRegistrationState {
  final bool enabled;
  final bool fcmReady;
  final String? lastSyncStatus;

  const PushRegistrationState({
    this.enabled = true,
    this.fcmReady = false,
    this.lastSyncStatus,
  });

  PushRegistrationState copyWith({
    bool? enabled,
    bool? fcmReady,
    String? lastSyncStatus,
  }) {
    return PushRegistrationState(
      enabled: enabled ?? this.enabled,
      fcmReady: fcmReady ?? this.fcmReady,
      lastSyncStatus: lastSyncStatus ?? this.lastSyncStatus,
    );
  }
}

class PushRegistrationNotifier extends StateNotifier<PushRegistrationState> {
  final WebApiClient _webApi;

  PushRegistrationNotifier({WebApiClient? webApi})
    : _webApi = webApi ?? const WebApiClient(),
      super(const PushRegistrationState()) {
    _loadPreference();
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
      state = state.copyWith(enabled: enabled);
    } catch (_) {
      // Keep default true if preferences are unavailable
    }
  }

  Future<void> setEnabled(bool value) async {
    state = state.copyWith(enabled: value);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(_kPushEnabledPrefKey, value);
    } catch (_) {}

    if (!value) {
      await unregisterDeviceToken();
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
