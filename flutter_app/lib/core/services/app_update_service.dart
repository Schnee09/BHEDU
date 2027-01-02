/// App Update Checker Service using GitHub Releases
library;

import 'dart:convert';
import 'dart:io';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String kCurrentAppVersion = String.fromEnvironment(
  'APP_VERSION',
  defaultValue: '1.5.9',
);
const String kGithubReleasesApiUrl =
    'https://api.github.com/repos/Schnee09/BHEDU/releases/latest';
const String kLatestApkDownloadUrl =
    'https://github.com/Schnee09/BHEDU/releases/latest/download/bh-edu-android.apk';

const String _kLastUpdateCheckKey = 'last_update_check_ms';
const String _kDismissedUpdateTagKey = 'dismissed_update_tag';

class AppUpdateInfo {
  final String latestTag;
  final String downloadUrl;
  final bool hasUpdate;
  final String? releaseNotes;

  const AppUpdateInfo({
    required this.latestTag,
    required this.downloadUrl,
    required this.hasUpdate,
    this.releaseNotes,
  });
}

List<int> _parseSemver(String raw) {
  final cleaned = raw
      .trim()
      .replaceFirst(RegExp(r'^(app-)?v', caseSensitive: false), '')
      .split('+')
      .first
      .split('-')
      .first;
  final parts = cleaned.split('.');
  return [
    parts.isNotEmpty ? int.tryParse(parts[0]) ?? 0 : 0,
    parts.length > 1 ? int.tryParse(parts[1]) ?? 0 : 0,
    parts.length > 2 ? int.tryParse(parts[2]) ?? 0 : 0,
  ];
}

/// Returns true when [latestTag] represents a strictly newer semver than [currentVersion].
bool isNewerVersion(String latestTag, String currentVersion) {
  final latest = _parseSemver(latestTag);
  final current = _parseSemver(currentVersion);
  for (var i = 0; i < 3; i++) {
    if (latest[i] > current[i]) return true;
    if (latest[i] < current[i]) return false;
  }
  return false;
}

/// Returns true if enough time has passed since the last background update check.
bool shouldCheckForUpdate({
  int? lastCheckMs,
  required int nowMs,
  Duration throttle = const Duration(hours: 12),
}) {
  if (lastCheckMs == null || lastCheckMs <= 0) return true;
  return (nowMs - lastCheckMs) >= throttle.inMilliseconds;
}

class AppUpdateService {
  const AppUpdateService();

  /// Checks GitHub Releases for a newer Android APK build.
  /// Returns null cleanly if offline or if no release exists yet.
  Future<AppUpdateInfo?> checkLatestRelease() async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      final request = await client.getUrl(Uri.parse(kGithubReleasesApiUrl));
      request.headers.set('Accept', 'application/vnd.github+json');
      request.headers.set('User-Agent', 'BH-EDU-Flutter/$kCurrentAppVersion');
      final response = await request.close().timeout(const Duration(seconds: 10));
      if (response.statusCode != 200) return null;

      final body = await response.transform(utf8.decoder).join();
      final json = jsonDecode(body) as Map<String, dynamic>;
      final tagName = (json['tag_name'] as String?)?.trim();
      if (tagName == null || tagName.isEmpty) return null;

      String downloadUrl = kLatestApkDownloadUrl;
      final assets = json['assets'];
      if (assets is List) {
        for (final asset in assets) {
          if (asset is Map<String, dynamic>) {
            final name = (asset['name'] as String?) ?? '';
            final url = asset['browser_download_url'] as String?;
            if (name.endsWith('.apk') && url != null && url.isNotEmpty) {
              downloadUrl = url;
              break;
            }
          }
        }
      }

      return AppUpdateInfo(
        latestTag: tagName,
        downloadUrl: downloadUrl,
        hasUpdate: isNewerVersion(tagName, kCurrentAppVersion),
        releaseNotes: json['body'] as String?,
      );
    } catch (_) {
      return null;
    } finally {
      client.close(force: true);
    }
  }
}

class AutoUpdateNotifier extends StateNotifier<AppUpdateInfo?> {
  final AppUpdateService _service;

  AutoUpdateNotifier({AppUpdateService service = const AppUpdateService()})
    : _service = service,
      super(null) {
    checkIfNeeded();
  }

  Future<void> checkIfNeeded({bool force = false}) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final nowMs = DateTime.now().millisecondsSinceEpoch;
      final lastCheckMs = prefs.getInt(_kLastUpdateCheckKey);
      if (!force &&
          !shouldCheckForUpdate(lastCheckMs: lastCheckMs, nowMs: nowMs)) {
        return;
      }

      final info = await _service.checkLatestRelease();
      await prefs.setInt(_kLastUpdateCheckKey, nowMs);
      if (info == null || !info.hasUpdate) {
        state = null;
        return;
      }

      final dismissedTag = prefs.getString(_kDismissedUpdateTagKey);
      if (!force && dismissedTag == info.latestTag) {
        state = null;
        return;
      }
      state = info;
    } catch (_) {
      // Ignore offline/pref failures cleanly
    }
  }

  Future<void> dismiss(String tag) async {
    state = null;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kDismissedUpdateTagKey, tag);
    } catch (_) {}
  }
}

final autoUpdateProvider =
    StateNotifierProvider<AutoUpdateNotifier, AppUpdateInfo?>((ref) {
      return AutoUpdateNotifier();
    });
