/// Authentication Providers using Riverpod
library;

import 'dart:async';
import 'dart:developer' as developer;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../core/services/cache_service.dart';
import '../../data/models/profile_model.dart';
import '../../data/repositories/auth_repository.dart';

/// Pure redirect helper so startup/auth routing logic can be unit-tested cleanly.
String? resolveAuthRedirect({
  required bool isLoading,
  required bool isLoggedIn,
  required String location,
}) {
  final isPublic = location == '/login' || location == '/forgot-password';
  if (isLoading) {
    return location == '/splash' ? null : '/splash';
  }
  if (!isLoggedIn) {
    return isPublic ? null : '/login';
  }
  if (isPublic || location == '/splash') {
    return '/dashboard';
  }
  return null;
}

/// Auth repository provider
final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository();
});

/// Current auth user provider (Stream of auth state changes)
final authStateProvider = StreamProvider<AuthState>((ref) {
  return Supabase.instance.client.auth.onAuthStateChange;
});

/// Auth notifier for managing profile state and login actions
class AuthNotifier extends StateNotifier<AsyncValue<ProfileModel?>> {
  final AuthRepository _authRepo;

  AuthNotifier(this._authRepo) : super(const AsyncValue.loading()) {
    _init(); // Auto check session on start
  }

  Future<void> _clearCachedProfile() async {
    try {
      await CacheService.clear(CacheKeys.userProfile);
    } catch (_) {}
  }

  Future<void> _saveCachedProfile(ProfileModel profile) async {
    try {
      final data = profile.toJson();
      data['id'] = profile.id;
      data['user_id'] = _authRepo.currentUser?.id ?? profile.userId ?? profile.id;
      await CacheService.saveJson(CacheKeys.userProfile, data);
    } catch (_) {}
  }

  Future<void> _init() async {
    try {
      final session = _authRepo.currentSession;
      if (session == null) {
        await _clearCachedProfile();
        state = const AsyncValue.data(null);
        return;
      }

      // Immediately restore matching cached profile so app skips login flash
      try {
        final cached = CacheService.getJson(CacheKeys.userProfile);
        if (cached != null) {
          final cachedUserId = cached['user_id'] as String?;
          final cachedId = cached['id'] as String?;
          if (cachedUserId == session.user.id || cachedId == session.user.id) {
            state = AsyncValue.data(ProfileModel.fromJson(cached));
            unawaited(refreshProfile());
            return;
          }
        }
      } catch (_) {}

      await refreshProfile();
    } catch (e) {
      developer.log('[Auth] _init failed', error: e);
      state = const AsyncValue.data(null);
    }
  }

  /// Reload user profile from database
  Future<void> refreshProfile() async {
    try {
      // Don't set loading state here to avoid UI flickering on refresh
      final profile = await _authRepo.getCurrentProfile();
      if (profile != null) {
        await _saveCachedProfile(profile);
      } else {
        await _clearCachedProfile();
      }
      state = AsyncValue.data(profile);
    } catch (e, st) {
      // Don't clear cached profile on transient offline/network error
      developer.log('[Auth] Failed to refresh profile', error: e);
      if (state.value == null) {
        state = AsyncValue.error(e, st);
      }
    }
  }

  /// Login
  Future<void> login(String email, String password) async {
    try {
      state = const AsyncValue.loading();
      await _authRepo.login(email, password);
      // After login success, fetch profile
      await refreshProfile();
    } catch (e, st) {
      state = AsyncValue.error(e, st);
      rethrow;
    }
  }

  /// Logout
  Future<void> logout() async {
    try {
      await _authRepo.logout();
    } catch (_) {
      // Force logout on UI even if api fails
    } finally {
      await CacheService.clearAll();
      await _clearCachedProfile();
      state = const AsyncValue.data(null);
    }
  }

  ProfileModel? get currentProfile => state.value;
}

final authNotifierProvider =
    StateNotifierProvider<AuthNotifier, AsyncValue<ProfileModel?>>((ref) {
      final authRepo = ref.watch(authRepositoryProvider);
      return AuthNotifier(authRepo);
    });
