import 'package:bh_edu/core/services/app_update_service.dart';
import 'package:bh_edu/core/services/cache_service.dart';
import 'package:bh_edu/core/services/notification_service.dart';
import 'package:bh_edu/core/services/push_registration_service.dart';
import 'package:bh_edu/data/models/activity_model.dart';
import 'package:bh_edu/data/models/notification_model.dart';
import 'package:bh_edu/data/repositories/notification_repository.dart';
import 'package:bh_edu/features/notifications/notifications_screen.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeNotificationRepository extends NotificationRepository {
  List<NotificationModel> items;
  bool shouldFail = false;

  _FakeNotificationRepository(this.items);

  @override
  Future<List<NotificationModel>> getNotifications({
    required String userId,
    int limit = 50,
  }) async {
    if (shouldFail) throw Exception('network error');
    return List<NotificationModel>.from(items);
  }

  @override
  Future<void> markAsRead(String id) async {
    if (shouldFail) throw Exception('mark failed');
    items = items
        .map((n) => n.id == id ? n.copyWith(isRead: true) : n)
        .toList();
  }

  @override
  Future<void> markAllAsRead(String userId) async {
    if (shouldFail) throw Exception('mark all failed');
    items = items.map((n) => n.copyWith(isRead: true)).toList();
  }

  @override
  Future<void> deleteNotification(String id) async {
    if (shouldFail) throw Exception('delete failed');
    items = items.where((n) => n.id != id).toList();
  }
}

NotificationModel _sampleNotif(
  String id, {
  bool isRead = false,
  String category = 'general',
  String? link,
}) {
  return NotificationModel(
    id: id,
    userId: 'user-1',
    title: 'Tiêu đề $id',
    message: 'Nội dung $id',
    type: NotificationType.info,
    createdAt: DateTime(2026, 12, 28, 8, 0),
    isRead: isRead,
    category: category,
    link: link,
  );
}

void main() {
  test('NotificationModel.fromJson handles missing user_id safely', () {
    final model = NotificationModel.fromJson({
      'id': 'n1',
      'title': 'Thông báo test',
      'message': 'Xin chào',
      'type': 'warning',
      'is_read': false,
      'category': 'academic',
      'link': '/dashboard/requests',
      'created_at': '2026-12-28T08:00:00Z',
    });

    expect(model.id, 'n1');
    expect(model.userId, '');
    expect(model.type, NotificationType.warning);
    expect(model.category, 'academic');
  });

  test('resolveNotificationRoute maps web links and categories', () {
    expect(
      resolveNotificationRoute(
        _sampleNotif(
          '1',
          category: 'finance',
          link: '/dashboard/parent/finance?child_id=abc',
        ),
      ),
      '/finance',
    );
    expect(
      resolveNotificationRoute(
        _sampleNotif('2', category: 'academic', link: '/dashboard/requests'),
      ),
      '/requests',
    );
    expect(
      resolveNotificationRoute(_sampleNotif('3', category: 'attendance')),
      '/attendance',
    );
    expect(
      resolveNotificationRoute(_sampleNotif('4', category: 'grade')),
      '/grades',
    );
    expect(
      resolveNotificationRoute(_sampleNotif('5', category: 'system')),
      '/settings',
    );
    expect(
      resolveNotificationRoute(_sampleNotif('6', category: 'general')),
      isNull,
    );
  });

  test(
    'NotificationsNotifier performs optimistic updates and detects new unread items',
    () async {
      final repo = _FakeNotificationRepository([
        _sampleNotif('n1', isRead: false),
        _sampleNotif('n2', isRead: true),
      ]);
      final notifier = NotificationsNotifier(
        repo,
        getCurrentUserId: () => 'user-1',
        pollInterval: null,
        initialUserId: 'user-1',
      );
      addTearDown(notifier.dispose);

      // Allow initial microtask refresh to finish
      await Future<void>.delayed(Duration.zero);
      expect(notifier.state.notifications.length, 2);
      expect(notifier.state.unreadCount, 1);
      expect(notifier.state.latestIncoming, isNull);

      // Simulate new unread notification arriving on subsequent refresh
      repo.items.insert(0, _sampleNotif('n3', isRead: false));
      await notifier.refresh(silent: true);
      expect(notifier.state.latestIncoming?.id, 'n3');
      notifier.clearLatestIncoming();
      expect(notifier.state.latestIncoming, isNull);

      // Optimistic markAsRead
      await notifier.markAsRead('n3');
      expect(notifier.state.unreadCount, 1);

      // Optimistic markAllAsRead
      await notifier.markAllAsRead();
      expect(notifier.state.unreadCount, 0);

      // Optimistic deleteNotification
      await notifier.deleteNotification('n2');
      expect(notifier.state.notifications.map((e) => e.id).toList(), [
        'n3',
        'n1',
      ]);
    },
  );

  test('resolvePushMessageRoute maps FCM data maps cleanly', () {
    expect(
      resolvePushMessageRoute({
        'link': '/dashboard/parent/finance?child_id=123',
        'category': 'finance',
      }),
      '/finance',
    );
    expect(resolvePushMessageRoute({'category': 'academic'}), '/requests');
    expect(resolvePushMessageRoute({}), isNull);
  });

  test('PushRegistrationState defaults are safe when FCM is inactive', () {
    const state = PushRegistrationState();
    expect(state.enabled, isTrue);
    expect(state.fcmReady, isFalse);
    expect(state.permissionGranted, isFalse);
    expect(state.currentToken, isNull);
  });

  test('shouldCheckForUpdate throttles background checks to 12 hours', () {
    const now = 100 * 60 * 60 * 1000; // 100h
    expect(shouldCheckForUpdate(lastCheckMs: null, nowMs: now), isTrue);
    expect(
      shouldCheckForUpdate(
        lastCheckMs: now - const Duration(hours: 6).inMilliseconds,
        nowMs: now,
      ),
      isFalse,
    );
    expect(
      shouldCheckForUpdate(
        lastCheckMs: now - const Duration(hours: 12).inMilliseconds,
        nowMs: now,
      ),
      isTrue,
    );
  });

  test('ActivityModel.fromJson parses Web /api/admin/audit-logs format safely', () {
    final model = ActivityModel.fromJson({
      'id': 'act-1',
      'type': 'info',
      'message': 'Đã tạo lớp Toán 9A',
      'user': 'Admin',
      'timestamp': '2026-12-29T10:00:00Z',
    });

    expect(model.id, 'act-1');
    expect(model.action, 'info');
    expect(model.message, 'Đã tạo lớp Toán 9A');
    expect(model.userEmail, 'Admin');
  });

  test('CacheService.clearAll removes cache_ keys without wiping session prefs', () async {
    SharedPreferences.setMockInitialValues({
      'cache_classes': '[]',
      'cache_user_profile': '{}',
      'supabase_persist_session_key': 'keep-me',
      'push_notifications_enabled': true,
    });
    await CacheService.init();
    await CacheService.clearAll();

    expect(CacheService.prefs.getString('cache_classes'), isNull);
    expect(CacheService.prefs.getString('cache_user_profile'), isNull);
    expect(CacheService.prefs.getString('supabase_persist_session_key'), 'keep-me');
    expect(CacheService.prefs.getBool('push_notifications_enabled'), isTrue);
  });
}
