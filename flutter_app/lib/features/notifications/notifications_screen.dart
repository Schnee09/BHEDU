/// Notifications Screen - View, filter, dismiss, and route notifications
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:timeago/timeago.dart' as timeago;
import '../../config/theme.dart';
import '../../core/l10n/app_strings.dart';
import '../../core/services/notification_service.dart';
import '../../data/models/notification_model.dart';

/// Maps web links and notification categories to valid Flutter app routes.
String? resolveNotificationRoute(NotificationModel notification) {
  final rawLink = notification.link?.trim();
  if (rawLink != null && rawLink.isNotEmpty) {
    final uri = Uri.tryParse(rawLink);
    final path = uri?.path ?? rawLink;

    const webToAppRoutes = <String, String>{
      '/dashboard/parent/finance': '/finance',
      '/dashboard/finance': '/finance',
      '/dashboard/attendance': '/attendance',
      '/dashboard/grades': '/grades',
      '/dashboard/requests': '/requests',
      '/dashboard/classes': '/classes',
      '/dashboard/students': '/students',
      '/dashboard/timetable': '/timetable',
      '/dashboard/announcements': '/announcements',
      '/dashboard/notifications': '/notifications',
      '/dashboard/settings': '/settings',
    };

    final mapped = webToAppRoutes[path];
    if (mapped != null) return mapped;

    const validAppPrefixes = <String>[
      '/attendance',
      '/grades',
      '/finance',
      '/requests',
      '/classes',
      '/students',
      '/settings',
      '/timetable',
      '/announcements',
      '/notifications',
      '/calendar',
      '/reports',
    ];
    if (validAppPrefixes.any((p) => path == p || path.startsWith('$p/'))) {
      return path;
    }
  }

  switch (notification.category) {
    case 'attendance':
      return '/attendance';
    case 'grade':
      return '/grades';
    case 'finance':
      return '/finance';
    case 'request':
    case 'academic':
      return '/requests';
    case 'system':
      return '/settings';
    default:
      return null;
  }
}

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _unreadOnly = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      ref.read(notificationsProvider.notifier).loadNotifications();
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(notificationsProvider);
    final items = _unreadOnly
        ? state.notifications.where((n) => !n.isRead).toList()
        : state.notifications;

    return Scaffold(
      appBar: AppBar(
        title: const Text(AppStrings.notifications),
        actions: [
          if (state.unreadCount > 0)
            TextButton(
              onPressed: () {
                ref.read(notificationsProvider.notifier).markAllAsRead();
              },
              child: const Text('Đánh dấu đã đọc'),
            ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(
              children: [
                FilterChip(
                  label: Text('Tất cả (${state.notifications.length})'),
                  selected: !_unreadOnly,
                  onSelected: (_) => setState(() => _unreadOnly = false),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  label: Text('Chưa đọc (${state.unreadCount})'),
                  selected: _unreadOnly,
                  onSelected: (_) => setState(() => _unreadOnly = true),
                ),
              ],
            ),
          ),
          Expanded(
            child: state.isLoading && state.notifications.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : state.error != null && state.notifications.isEmpty
                ? _ErrorState(
                    message: state.error!,
                    onRetry: () {
                      ref
                          .read(notificationsProvider.notifier)
                          .loadNotifications();
                    },
                  )
                : items.isEmpty
                ? _EmptyState(unreadOnly: _unreadOnly)
                : RefreshIndicator(
                    onRefresh: () async {
                      await ref
                          .read(notificationsProvider.notifier)
                          .loadNotifications();
                    },
                    child: ListView.builder(
                      padding: const EdgeInsets.all(8),
                      itemCount: items.length,
                      itemBuilder: (context, index) {
                        final notification = items[index];
                        return Dismissible(
                          key: ValueKey('notif-${notification.id}'),
                          direction: DismissDirection.endToStart,
                          background: Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.symmetric(horizontal: 20),
                            alignment: Alignment.centerRight,
                            decoration: BoxDecoration(
                              color: AppColors.error,
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(
                              Icons.delete_outline,
                              color: Colors.white,
                            ),
                          ),
                          onDismissed: (_) {
                            ref
                                .read(notificationsProvider.notifier)
                                .deleteNotification(notification.id);
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('Đã xóa thông báo'),
                                duration: Duration(seconds: 2),
                              ),
                            );
                          },
                          child: _NotificationCard(
                            notification: notification,
                            onTap: () {
                              ref
                                  .read(notificationsProvider.notifier)
                                  .markAsRead(notification.id);
                              final route = resolveNotificationRoute(
                                notification,
                              );
                              if (route != null) {
                                context.push(route);
                              }
                            },
                          ),
                        );
                      },
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class _NotificationCard extends StatelessWidget {
  final NotificationModel notification;
  final VoidCallback onTap;

  const _NotificationCard({required this.notification, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      color: notification.isRead ? null : AppColors.primary.withAlpha(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: notification.color.withAlpha(30),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(notification.icon, color: notification.color),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            notification.title,
                            style: TextStyle(
                              fontWeight: notification.isRead
                                  ? FontWeight.normal
                                  : FontWeight.bold,
                            ),
                          ),
                        ),
                        if (!notification.isRead)
                          Container(
                            width: 8,
                            height: 8,
                            decoration: const BoxDecoration(
                              color: AppColors.primary,
                              shape: BoxShape.circle,
                            ),
                          ),
                      ],
                    ),
                    if ((notification.message ?? '').isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        notification.message!,
                        style: TextStyle(
                          color: context.textSecondary,
                          fontSize: 13,
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Text(
                      timeago.format(notification.createdAt, locale: 'vi'),
                      style: const TextStyle(
                        color: AppColors.textMuted,
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  final bool unreadOnly;

  const _EmptyState({required this.unreadOnly});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(
            Icons.notifications_off_outlined,
            size: 64,
            color: AppColors.textMuted,
          ),
          const SizedBox(height: 16),
          Text(
            unreadOnly
                ? 'Không có thông báo chưa đọc'
                : 'Không có thông báo mới',
            style: TextStyle(color: context.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const _ErrorState({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.error_outline, size: 48, color: AppColors.error),
            const SizedBox(height: 12),
            const Text(
              'Không thể tải thông báo',
              style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
            ),
            const SizedBox(height: 6),
            Text(
              message,
              textAlign: TextAlign.center,
              style: TextStyle(color: context.textSecondary, fontSize: 13),
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Thử lại'),
            ),
          ],
        ),
      ),
    );
  }
}
