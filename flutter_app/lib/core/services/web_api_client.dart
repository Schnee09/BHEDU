/// Authenticated HTTP client for calling BH-EDU Next.js API routes
/// Automatically attaches the current Supabase access token as a Bearer JWT.
library;

import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../constants/app_constants.dart';

class WebApiException implements Exception {
  final int statusCode;
  final String message;

  const WebApiException(this.statusCode, this.message);

  @override
  String toString() => message;
}

class WebApiClient {
  static final HttpClient _sharedClient = HttpClient()
    ..connectionTimeout = ApiConstants.timeout
    ..idleTimeout = const Duration(seconds: 30);

  final String baseUrl;
  final Duration timeout;

  const WebApiClient({
    this.baseUrl = ApiConstants.webBaseUrl,
    this.timeout = ApiConstants.timeout,
  });

  static HttpClient get sharedClient => _sharedClient;

  String? _getAccessToken() {
    try {
      return Supabase.instance.client.auth.currentSession?.accessToken;
    } catch (_) {
      return null;
    }
  }

  Uri buildUri(String path, [Map<String, String>? queryParameters]) {
    final normalizedBase = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl;
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    final uri = Uri.parse('$normalizedBase$normalizedPath');
    if (queryParameters == null || queryParameters.isEmpty) return uri;
    final merged = Map<String, String>.from(uri.queryParameters)..addAll(queryParameters);
    return uri.replace(queryParameters: merged);
  }

  Future<Map<String, dynamic>> getJson(
    String path, {
    Map<String, String>? queryParameters,
  }) {
    return _send('GET', path, queryParameters: queryParameters);
  }

  Future<Map<String, dynamic>> postJson(
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? headers,
  }) {
    return _send('POST', path, body: body, extraHeaders: headers);
  }

  Future<Map<String, dynamic>> putJson(
    String path, {
    Map<String, dynamic>? body,
  }) {
    return _send('PUT', path, body: body);
  }

  Future<Map<String, dynamic>> patchJson(
    String path, {
    Map<String, dynamic>? body,
  }) {
    return _send('PATCH', path, body: body);
  }

  Future<Map<String, dynamic>> deleteJson(
    String path, {
    Map<String, dynamic>? body,
  }) {
    return _send('DELETE', path, body: body);
  }

  /// Upload a single file using multipart/form-data (RFC 2046).
  Future<Map<String, dynamic>> postMultipartFile(
    String path, {
    required String fieldName,
    required File file,
    String? filename,
    String? contentType,
  }) async {
    final uri = buildUri(path);
    final boundary = '----bhedu_${DateTime.now().millisecondsSinceEpoch}';
    final resolvedName = filename ?? file.uri.pathSegments.last;
    final lowerName = resolvedName.toLowerCase();
    final resolvedMime = contentType ??
        (lowerName.endsWith('.png')
            ? 'image/png'
            : lowerName.endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg');

    final safeName = resolvedName.replaceAll('"', '_');
    final fileBytes = await file.readAsBytes();
    final builder = BytesBuilder(copy: false)
      ..add(utf8.encode('--$boundary\r\n'))
      ..add(
        utf8.encode(
          'Content-Disposition: form-data; name="$fieldName"; filename="$safeName"\r\n',
        ),
      )
      ..add(utf8.encode('Content-Type: $resolvedMime\r\n\r\n'))
      ..add(fileBytes)
      ..add(utf8.encode('\r\n--$boundary--\r\n'));
    final payload = builder.takeBytes();

    try {
      final request = await _sharedClient.postUrl(uri).timeout(timeout);
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      request.headers.set(
        HttpHeaders.contentTypeHeader,
        'multipart/form-data; boundary=$boundary',
      );
      request.contentLength = payload.length;
      final token = _getAccessToken();
      if (token != null && token.isNotEmpty) {
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      request.add(payload);

      final response = await request.close().timeout(timeout);
      final rawText = await response.transform(utf8.decoder).join().timeout(timeout);

      Map<String, dynamic> decoded = {};
      if (rawText.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(rawText);
          if (parsed is Map<String, dynamic>) {
            decoded = parsed;
          } else {
            decoded = {'data': parsed};
          }
        } catch (_) {
          decoded = {'raw': rawText};
        }
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        final msg = (decoded['error'] ??
                decoded['message'] ??
                'Tải tệp thất bại (${response.statusCode})')
            .toString();
        throw WebApiException(response.statusCode, msg);
      }

      return decoded;
    } on WebApiException {
      rethrow;
    } catch (e) {
      throw WebApiException(0, 'Không thể kết nối máy chủ: $e');
    }
  }

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    Map<String, String>? queryParameters,
    Map<String, dynamic>? body,
    Map<String, String>? extraHeaders,
  }) async {
    final uri = buildUri(path, queryParameters);
    final client = _sharedClient;

    try {
      final request = await client.openUrl(method, uri).timeout(timeout);
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      final token = _getAccessToken();
      if (token != null && token.isNotEmpty) {
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      }
      if (extraHeaders != null) {
        extraHeaders.forEach((key, value) => request.headers.set(key, value));
      }
      if (body != null) {
        request.headers.contentType = ContentType.json;
        request.write(jsonEncode(body));
      }

      final response = await request.close().timeout(timeout);
      final rawText = await response.transform(utf8.decoder).join().timeout(timeout);

      Map<String, dynamic> decoded = {};
      if (rawText.trim().isNotEmpty) {
        try {
          final parsed = jsonDecode(rawText);
          if (parsed is Map<String, dynamic>) {
            decoded = parsed;
          } else {
            decoded = {'data': parsed};
          }
        } catch (_) {
          decoded = {'raw': rawText};
        }
      }

      if (response.statusCode < 200 || response.statusCode >= 300) {
        final msg = (decoded['error'] ??
                decoded['message'] ??
                'Yêu cầu thất bại (${response.statusCode})')
            .toString();
        throw WebApiException(response.statusCode, msg);
      }

      return decoded;
    } on WebApiException {
      rethrow;
    } catch (e) {
      throw WebApiException(0, 'Không thể kết nối máy chủ: $e');
    }
  }
}

final webApiClientProvider = Provider<WebApiClient>((ref) => const WebApiClient());
