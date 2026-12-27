/// Notification Repository - strictly synced with Web API /api/notifications
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/supabase_config.dart';
import '../../core/services/web_api_client.dart';
import '../models/notification_model.dart';

final notificationRepositoryProvider = Provider<NotificationRepository>((ref) {
  return NotificationRepository(webApi: ref.read(webApiClientProvider));
});

class NotificationRepository {
  final WebApiClient _webApi;

  NotificationRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get notifications for the current user via Web API (clamps limit <= 100)
  Future<List<NotificationModel>> getNotifications({
    required String userId,
    int limit = 50,
  }) async {
    final safeLimit = limit.clamp(1, 100);
    final json = await _webApi.getJson(
      '/api/notifications',
      queryParameters: {'page': '1', 'limit': '$safeLimit'},
    );
    final raw = json['notifications'] ?? json['data'];
    if (raw is List) {
      return raw
          .whereType<Map<String, dynamic>>()
          .map((item) => NotificationModel.fromJson(item))
          .toList();
    }
    return const [];
  }

  /// Mark a notification as read via Web API
  Future<void> markAsRead(String id) async {
    await _webApi.patchJson('/api/notifications/$id');
  }

  /// Mark all notifications as read for a user via Web API
  Future<void> markAllAsRead(String userId) async {
    await _webApi.patchJson('/api/notifications');
  }

  /// Delete a notification via Web API
  Future<void> deleteNotification(String id) async {
    await _webApi.deleteJson('/api/notifications/$id');
  }

  /// Stream of notification changes for realtime updates (gracefully ignored if RLS blocks)
  Stream<List<NotificationModel>> watchNotifications(String userId) {
    return supabase
        .from('notifications')
        .stream(primaryKey: ['id'])
        .eq('user_id', userId)
        .order('created_at', ascending: false)
        .map((records) => records.map((json) => NotificationModel.fromJson(json)).toList());
  }
}
