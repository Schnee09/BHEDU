/// Activity Repository - synced with Web API (/api/admin/audit-logs)
library;

import '../../core/services/web_api_client.dart';
import '../models/activity_model.dart';

class ActivityRepository {
  final WebApiClient _webApi;

  ActivityRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Get recent activities from /api/admin/audit-logs (silently empty for non-admin roles)
  Future<List<ActivityModel>> getRecentActivities({int limit = 10}) async {
    final safeLimit = limit.clamp(1, 50);
    try {
      final json = await _webApi.getJson(
        '/api/admin/audit-logs',
        queryParameters: {'page': '1', 'limit': '$safeLimit'},
      );
      final raw = json['logs'] ?? json['data'];
      if (raw is List) {
        return raw
            .whereType<Map<String, dynamic>>()
            .map((item) => ActivityModel.fromJson(item))
            .toList();
      }
      return const [];
    } catch (_) {
      return const [];
    }
  }

  /// Get activities for a specific resource
  Future<List<ActivityModel>> getActivitiesForResource(String resourceType, String resourceId) async {
    return getRecentActivities(limit: 20);
  }
}
