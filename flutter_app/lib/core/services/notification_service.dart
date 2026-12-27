/// Notification Service for in-app alerts, polling, and optimistic actions
library;

import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/models/notification_model.dart';
import '../../data/repositories/notification_repository.dart';
import '../../shared/providers/auth_provider.dart';

/// Notifications state
class NotificationsState {
  final List<NotificationModel> notifications;
  final bool isLoading;
  final String? error;
  final NotificationModel? latestIncoming;

  const NotificationsState({
    this.notifications = const [],
    this.isLoading = false,
    this.error,
    this.latestIncoming,
  });

  int get unreadCount => notifications.where((n) => !n.isRead).length;

  NotificationsState copyWith({
    List<NotificationModel>? notifications,
    bool? isLoading,
    String? error,
    bool clearError = false,
    NotificationModel? latestIncoming,
    bool clearLatestIncoming = false,
  }) {
    return NotificationsState(
      notifications: notifications ?? this.notifications,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
      latestIncoming: clearLatestIncoming
          ? null
          : (latestIncoming ?? this.latestIncoming),
    );
  }
}

/// Notifications notifier powered by Web API polling & optimistic updates
class NotificationsNotifier extends StateNotifier<NotificationsState> {
  final NotificationRepository _repository;
  final String? Function() _getCurrentUserId;
  final Duration? _pollInterval;

  Timer? _pollTimer;
  Set<String> _knownIds = {};
  bool _hasInitialized = false;
  bool _isRefreshing = false;

  NotificationsNotifier(
    this._repository, {
    required String? Function() getCurrentUserId,
    Duration? pollInterval = const Duration(seconds: 60),
    String? initialUserId,
  }) : _getCurrentUserId = getCurrentUserId,
       _pollInterval = pollInterval,
       super(const NotificationsState()) {
    onUserChanged(initialUserId);
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  void onUserChanged(String? userId) {
    _pollTimer?.cancel();
    if (userId == null || userId.isEmpty) {
      _knownIds = {};
      _hasInitialized = false;
      state = const NotificationsState();
      return;
    }

    refresh();
    final interval = _pollInterval;
    if (interval != null) {
      _pollTimer = Timer.periodic(interval, (_) {
        refresh(silent: true);
      });
    }
  }

  Future<void> loadNotifications() => refresh();

  Future<void> refresh({bool silent = false}) async {
    final userId = _getCurrentUserId();
    if (userId == null || userId.isEmpty || _isRefreshing) return;

    _isRefreshing = true;
    if (!silent) {
      state = state.copyWith(isLoading: true, clearError: true);
    }

    try {
      final fetched = await _repository.getNotifications(userId: userId);
      NotificationModel? incoming;

      if (_hasInitialized) {
        for (final item in fetched) {
          if (!item.isRead && !_knownIds.contains(item.id)) {
            incoming = item;
            break;
          }
        }
      }

      _knownIds = fetched.map((n) => n.id).toSet();
      _hasInitialized = true;

      state = state.copyWith(
        notifications: fetched,
        isLoading: false,
        clearError: true,
        latestIncoming: incoming,
      );
    } catch (e) {
      if (!silent) {
        state = state.copyWith(isLoading: false, error: e.toString());
      } else {
        debugPrint('Silent notification refresh failed: $e');
      }
    } finally {
      _isRefreshing = false;
    }
  }

  void clearLatestIncoming() {
    if (state.latestIncoming != null) {
      state = state.copyWith(clearLatestIncoming: true);
    }
  }

  Future<void> markAsRead(String id) async {
    final previous = state.notifications;
    final idx = previous.indexWhere((n) => n.id == id);
    if (idx == -1 || previous[idx].isRead) return;

    final updated = List<NotificationModel>.from(previous);
    updated[idx] = updated[idx].copyWith(isRead: true);
    state = state.copyWith(notifications: updated, clearError: true);

    try {
      await _repository.markAsRead(id);
    } catch (e) {
      state = state.copyWith(notifications: previous, error: e.toString());
      debugPrint('Error marking notification as read: $e');
    }
  }

  Future<void> markAllAsRead() async {
    final userId = _getCurrentUserId();
    if (userId == null || userId.isEmpty) return;

    final previous = state.notifications;
    if (previous.every((n) => n.isRead)) return;

    final updated = previous.map((n) => n.copyWith(isRead: true)).toList();
    state = state.copyWith(notifications: updated, clearError: true);

    try {
      await _repository.markAllAsRead(userId);
    } catch (e) {
      state = state.copyWith(notifications: previous, error: e.toString());
      debugPrint('Error marking all notifications as read: $e');
    }
  }

  Future<void> deleteNotification(String id) async {
    final previous = state.notifications;
    final exists = previous.any((n) => n.id == id);
    if (!exists) return;

    final updated = previous.where((n) => n.id != id).toList();
    state = state.copyWith(notifications: updated, clearError: true);

    try {
      await _repository.deleteNotification(id);
      _knownIds.remove(id);
    } catch (e) {
      state = state.copyWith(notifications: previous, error: e.toString());
      debugPrint('Error deleting notification: $e');
    }
  }
}

/// Notifications provider
final notificationsProvider =
    StateNotifierProvider<NotificationsNotifier, NotificationsState>((ref) {
      final repository = ref.watch(notificationRepositoryProvider);
      final notifier = NotificationsNotifier(
        repository,
        getCurrentUserId: () => ref.read(authNotifierProvider).value?.id,
        initialUserId: ref.read(authNotifierProvider).value?.id,
      );

      ref.listen(authNotifierProvider, (prev, next) {
        final prevId = prev?.value?.id;
        final nextId = next.value?.id;
        if (prevId != nextId) {
          notifier.onUserChanged(nextId);
        }
      });

      return notifier;
    });
