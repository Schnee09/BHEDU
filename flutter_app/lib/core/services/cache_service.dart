/// Offline Cache Service - Local data caching with SharedPreferences
/// Safe to call before init() (e.g., in unit tests without SharedPreferences setup).
library;

import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Cache keys
class CacheKeys {
  static const userProfile = 'cache_user_profile';
  static const students = 'cache_students';
  static const classes = 'cache_classes';
  static const attendance = 'cache_attendance';
  static const grades = 'cache_grades';
  static const timetable = 'cache_timetable';
  static const lastSync = 'cache_last_sync';
}

/// Cache service for offline support
class CacheService {
  static SharedPreferences? _prefs;
  static bool _lastFetchWasOffline = false;

  static bool get isInitialized => _prefs != null;
  static bool get lastFetchWasOffline => _lastFetchWasOffline;

  static void markOfflineFallback(bool offline) {
    _lastFetchWasOffline = offline;
  }

  /// Initialize shared preferences
  static Future<void> init() async {
    _prefs = await SharedPreferences.getInstance();
  }

  /// Get SharedPreferences instance
  static SharedPreferences get prefs {
    if (_prefs == null) {
      throw Exception('CacheService not initialized. Call CacheService.init() first.');
    }
    return _prefs!;
  }

  /// Save JSON data to cache (no-op if uninitialized)
  static Future<bool> saveJson(String key, Map<String, dynamic> data) async {
    if (_prefs == null) return false;
    return _prefs!.setString(key, jsonEncode(data));
  }

  /// Save list to cache (no-op if uninitialized)
  static Future<bool> saveList(String key, List<Map<String, dynamic>> data) async {
    if (_prefs == null) return false;
    return _prefs!.setString(key, jsonEncode(data));
  }

  /// Get JSON data from cache
  static Map<String, dynamic>? getJson(String key) {
    if (_prefs == null) return null;
    final data = _prefs!.getString(key);
    if (data == null) return null;
    try {
      return jsonDecode(data) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  /// Get list from cache
  static List<Map<String, dynamic>>? getList(String key) {
    if (_prefs == null) return null;
    final data = _prefs!.getString(key);
    if (data == null) return null;
    try {
      final list = jsonDecode(data) as List;
      return list.whereType<Map<String, dynamic>>().toList();
    } catch (_) {
      return null;
    }
  }

  /// Clear specific cache
  static Future<bool> clear(String key) async {
    if (_prefs == null) return false;
    return _prefs!.remove(key);
  }

  /// Clear only app cache keys (preserves Supabase session & user preferences)
  static Future<bool> clearAll() async {
    if (_prefs == null) return false;
    final keysToRemove = _prefs!
        .getKeys()
        .where((key) => key.startsWith('cache_'))
        .toList();
    var ok = true;
    for (final key in keysToRemove) {
      final removed = await _prefs!.remove(key);
      if (!removed) ok = false;
    }
    _lastFetchWasOffline = false;
    return ok;
  }

  /// Get last sync time
  static DateTime? getLastSync() {
    if (_prefs == null) return null;
    final timestamp = _prefs!.getInt(CacheKeys.lastSync);
    if (timestamp == null) return null;
    return DateTime.fromMillisecondsSinceEpoch(timestamp);
  }

  /// Update last sync time
  static Future<bool> updateLastSync() async {
    if (_prefs == null) return false;
    return _prefs!.setInt(CacheKeys.lastSync, DateTime.now().millisecondsSinceEpoch);
  }

  /// Check if cache is valid (within 1 hour)
  static bool isCacheValid() {
    final lastSync = getLastSync();
    if (lastSync == null) return false;
    return DateTime.now().difference(lastSync).inHours < 1;
  }

  /// Human-readable last sync label in Vietnamese
  static String formatLastSync() {
    final lastSync = getLastSync();
    if (lastSync == null) return 'chưa rõ thời gian';
    final diff = DateTime.now().difference(lastSync);
    if (diff.inMinutes < 1) return 'vừa đồng bộ';
    if (diff.inMinutes < 60) return '${diff.inMinutes} phút trước';
    if (diff.inHours < 24) return '${diff.inHours} giờ trước';
    return '${diff.inDays} ngày trước';
  }
}

/// Network connectivity state
enum ConnectivityState { online, offline }

/// Connectivity provider (simplified)
final connectivityProvider = StateProvider<ConnectivityState>((ref) {
  return ConnectivityState.online;
});

/// Scoped offline cache indicators per screen so one offline fetch doesn't leak banners globally
final isOfflineCacheActiveProvider = StateProvider<bool>((ref) => false);
final studentsOfflineCacheProvider = StateProvider<bool>((ref) => false);
final classesOfflineCacheProvider = StateProvider<bool>((ref) => false);
final timetableOfflineCacheProvider = StateProvider<bool>((ref) => false);

/// Cache status provider
final cacheStatusProvider = Provider<CacheStatus>((ref) {
  final lastSync = CacheService.getLastSync();
  final isValid = CacheService.isCacheValid();

  return CacheStatus(
    lastSync: lastSync,
    isValid: isValid,
  );
});

class CacheStatus {
  final DateTime? lastSync;
  final bool isValid;

  CacheStatus({this.lastSync, required this.isValid});

  String get lastSyncText {
    if (lastSync == null) return 'Chưa đồng bộ';
    final diff = DateTime.now().difference(lastSync!);
    if (diff.inMinutes < 1) return 'Vừa đồng bộ';
    if (diff.inMinutes < 60) return '${diff.inMinutes} phút trước';
    if (diff.inHours < 24) return '${diff.inHours} giờ trước';
    return '${diff.inDays} ngày trước';
  }
}
