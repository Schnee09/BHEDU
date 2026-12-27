/// Notification Repository - synced with Web API /api/notifications
library;

import 'dart:developer' as developer;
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

  /// Get notifications for the current user (prefers Web API)
  Future<List<NotificationModel>> getNotifications({
    required String userId,
    int limit = 50,
  }) async {
    try {
      final json = await _webApi.getJson(
        '/api/notifications',
        queryParameters: {'page': '1', 'limit': '$limit'},
      );
      final raw = json['notifications'] ?? json['data'];
      if (raw is List) {
        return raw
            .whereType<Map<String, dynamic>>()
            .map((item) => NotificationModel.fromJson(item))
            .toList();
      }
    } catch (e) {
      developer.log('[NotificationRepository] Web API fallback: $e');
    }

    final response = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', ascending: false)
        .limit(limit);

    return (response as List)
        .map((json) => NotificationModel.fromJson(json as Map<String, dynamic>))
        .toList();
  }

  /// Mark a notification as read
  Future<void> markAsRead(String id) async {
    await supabase.from('notifications').update({'is_read': true}).eq('id', id);
  }

  /// Mark all notifications as read for a user
  Future<void> markAllAsRead(String userId) async {
    try {
      await _webApi.patchJson('/api/notifications');
      return;
    } catch (e) {
      developer.log('[NotificationRepository] markAllAsRead API fallback: $e');
    }

    await supabase
        .from('notifications')
        .update({'is_read': true})
        .eq('user_id', userId)
        .eq('is_read', false);
  }

  /// Delete a notification
  Future<void> deleteNotification(String id) async {
    await supabase.from('notifications').delete().eq('id', id);
  }

  /// Stream of notification changes for realtime updates
  Stream<List<NotificationModel>> watchNotifications(String userId) {
    return supabase
        .from('notifications')
        .stream(primaryKey: ['id'])
        .eq('user_id', userId)
        .order('created_at', ascending: false)
        .map((records) => records.map((json) => NotificationModel.fromJson(json)).toList());
  }
}
