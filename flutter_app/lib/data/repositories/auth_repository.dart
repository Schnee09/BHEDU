/// Auth Repository
/// Handles authentication (Email / Phone / Student Code) and user profile loading
library;

import 'dart:convert';
import 'dart:developer' as developer;
import 'dart:io';
import '../../core/constants/app_constants.dart';
import '../../core/services/web_api_client.dart';
import '../models/profile_model.dart';
import 'base_repository.dart';

class AuthRepository extends BaseRepository {
  final WebApiClient _webApi;

  AuthRepository({WebApiClient? webApi}) : _webApi = webApi ?? const WebApiClient();

  /// Pure fallback email resolution when Web API lookup is unreachable.
  static String fallbackLoginEmail(String identifier) {
    final trimmed = identifier.trim();
    if (trimmed.contains('@')) {
      return trimmed.toLowerCase();
    }
    if (trimmed.toUpperCase().startsWith('HS')) {
      return '${trimmed.toLowerCase()}@student.bhedu.vn';
    }
    return '${trimmed.toLowerCase()}@bhedu.vn';
  }

  /// Resolve email, personal_email, phone number, student code, or username via Web API.
  Future<String> resolveLoginEmail(String identifier) async {
    final trimmed = identifier.trim();

    final uri = Uri.parse('${ApiConstants.webBaseUrl}/api/auth/lookup-identifier');
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 15);
    try {
      final request = await client.postUrl(uri);
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode({'identifier': trimmed}));
      final response = await request.close().timeout(const Duration(seconds: 15));
      final body = await response.transform(utf8.decoder).join();

      if (response.statusCode >= 200 && response.statusCode < 300) {
        final decoded = jsonDecode(body) as Map<String, dynamic>;
        final data = decoded['data'] as Map<String, dynamic>?;
        final email = (data?['email'] ?? decoded['email']) as String?;
        if (email != null && email.contains('@')) {
          return email.trim().toLowerCase();
        }
      }
    } catch (e) {
      developer.log('[AuthRepository] Identifier lookup fallback: $e');
    } finally {
      client.close(force: true);
    }

    return fallbackLoginEmail(trimmed);
  }

  /// Login with email, phone number, or student code + password
  Future<AuthResponse> login(String identifier, String password) async {
    return handleAsyncErrors(() async {
      final email = await resolveLoginEmail(identifier);
      return await supabase.auth.signInWithPassword(
        email: email,
        password: password,
      );
    });
  }

  /// Logout
  Future<void> logout() async {
    return handleAsyncErrors(() async {
      await supabase.auth.signOut();
    });
  }

  /// Get current user profile (prefers Web API /api/profile)
  Future<ProfileModel?> getCurrentProfile() async {
    return handleAsyncErrors(() async {
      final user = currentUser;
      if (user == null) return null;

      developer.log('[AuthRepository] Fetching profile for user: ${user.id}');

      try {
        final json = await _webApi.getJson('/api/profile');
        final data = json['profile'] is Map<String, dynamic>
            ? json['profile'] as Map<String, dynamic>
            : json;
        if (data['id'] != null) {
          return ProfileModel.fromJson(data);
        }
      } catch (e) {
        developer.log('[AuthRepository] /api/profile fallback: $e');
      }

      final response = await supabase
          .from('profiles')
          .select()
          .eq('user_id', user.id)
          .maybeSingle();

      if (response == null) {
        final responseById = await supabase
            .from('profiles')
            .select()
            .eq('id', user.id)
            .maybeSingle();

        if (responseById != null) {
          return ProfileModel.fromJson(responseById);
        }
        return null;
      }

      return ProfileModel.fromJson(response);
    });
  }
}
