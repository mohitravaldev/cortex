import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'storage_service.dart';

class ApiService {
  // kIsWeb must be checked before Platform.isWindows — dart:io is unavailable on web.
  static String get _baseUrl {
    if (kIsWeb || Platform.isWindows) return 'http://localhost:3000/api/v1';
    return 'http://192.168.1.4:3000/api/v1'; // Android real device
  }

  late final Dio _dio;
  final StorageService _storage;

  ApiService(this._storage) {
    _dio = Dio(BaseOptions(
      baseUrl: _baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 30),
      headers: {'Content-Type': 'application/json'},
    ));

    _dio.interceptors.add(_AuthInterceptor(_storage, _baseUrl));
  }

  // ─── Auth ──────────────────────────────────────────────────────────────────

  Future<Map<String, dynamic>> register(String email, String password) async {
    final res = await _dio.post('/auth/register', data: {
      'email': email,
      'password': password,
    });
    return res.data as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> login(String email, String password) async {
    final res = await _dio.post('/auth/login', data: {
      'email': email,
      'password': password,
    });
    return res.data as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> refresh(String refreshToken) async {
    final res = await _dio.post('/auth/refresh', data: {
      'refreshToken': refreshToken,
    });
    return res.data as Map<String, dynamic>;
  }

  // ─── Notes ─────────────────────────────────────────────────────────────────

  Future<List<Map<String, dynamic>>> getNotes() async {
    final allNotes = <Map<String, dynamic>>[];
    String? cursor;

    do {
      final res = await _dio.get('/notes', queryParameters: {
        'limit': 100,
        if (cursor != null) 'cursor': cursor,
      });
      final data = res.data as Map<String, dynamic>;
      final items = (data['items'] as List).cast<Map<String, dynamic>>();
      allNotes.addAll(items);
      cursor = data['hasMore'] == true ? data['nextCursor'] as String? : null;
    } while (cursor != null);

    return allNotes;
  }

  Future<Map<String, dynamic>> createNote({
    required String title,
    required String body,
    List<Map<String, dynamic>>? attachments,
  }) async {
    final res = await _dio.post('/notes', data: {
      'title': title,
      'body': body,
      if (attachments != null) 'attachments': attachments,
    });
    return res.data as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> syncNotes(
    List<Map<String, dynamic>> notes,
  ) async {
    final res = await _dio.post('/notes/sync', data: {'notes': notes});
    return res.data as Map<String, dynamic>;
  }

  // ─── AI / RAG ──────────────────────────────────────────────────────────────

  Future<Map<String, dynamic>> query({
    required String question,
    int page = 1,
    int pageSize = 8,
  }) async {
    final res = await _dio.post('/ai/query', data: {
      'question': question,
      'page': page,
      'pageSize': pageSize,
    });
    return res.data as Map<String, dynamic>;
  }
}

// ─── Auth interceptor (auto-attach token + refresh on 401) ─────────────────

class _AuthInterceptor extends Interceptor {
  final StorageService _storage;
  final String _baseUrl;

  _AuthInterceptor(this._storage, this._baseUrl);

  @override
  Future<void> onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _storage.getAccessToken();
    if (token != null) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    if (err.response?.statusCode == 401) {
      try {
        final refreshToken = await _storage.getRefreshToken();
        if (refreshToken == null) {
          handler.next(err);
          return;
        }

        // Use a fresh Dio instance with NO interceptors for the refresh call.
        // If we used the main _dio instance, the expired access token would be
        // attached again by onRequest, causing a second 401 → recursive loop
        // that ends with the user being silently logged out.
        final refreshDio = Dio(BaseOptions(
          baseUrl: _baseUrl,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 30),
          headers: {'Content-Type': 'application/json'},
        ));

        final res = await refreshDio.post(
          '/auth/refresh',
          data: {'refreshToken': refreshToken},
        );
        final data = res.data as Map<String, dynamic>;
        final newAccess = data['accessToken'] as String;
        final newRefresh = data['refreshToken'] as String;
        await _storage.saveTokens(
            accessToken: newAccess, refreshToken: newRefresh);

        // Retry the original request with the new access token.
        final opts = err.requestOptions;
        opts.headers['Authorization'] = 'Bearer $newAccess';
        final retryDio = Dio(BaseOptions(
          baseUrl: _baseUrl,
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 30),
        ));
        final retryRes = await retryDio.fetch(opts);
        handler.resolve(retryRes);
        return;
      } catch (_) {
        await _storage.clearAll();
      }
    }
    handler.next(err);
  }
}
