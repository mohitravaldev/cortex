import 'package:flutter/foundation.dart';
import 'api_service.dart';
import 'storage_service.dart';
import '../models/user.dart';

class AuthService {
  final ApiService _api;
  final StorageService _storage;

  AuthService(this._api, this._storage);

  Future<User> register(String email, String password) async {
    final data = await _api.register(email, password);
    return _handleAuthResponse(data);
  }

  Future<User> login(String email, String password) async {
    try {
      final data = await _api.login(email, password);
      return _handleAuthResponse(data);
    } catch (e, st) {
      debugPrint('[AuthService] login error: $e');
      debugPrint('[AuthService] stacktrace: $st');
      rethrow;
    }
  }

  Future<User?> restoreSession() async {
    final accessToken = await _storage.getAccessToken();
    final refreshToken = await _storage.getRefreshToken();
    final userId = await _storage.getUserId();
    final email = await _storage.getUserEmail();

    if (accessToken == null || userId == null || email == null) return null;

    return User(
      id: userId,
      email: email,
      accessToken: accessToken,
      refreshToken: refreshToken ?? '',
    );
  }

  Future<void> logout() async {
    await _storage.clearAll();
  }

  Future<User> _handleAuthResponse(Map<String, dynamic> data) async {
    final accessToken = data['accessToken'] as String;
    final refreshToken = data['refreshToken'] as String;
    final userMap = data['user'] as Map<String, dynamic>;

    await Future.wait([
      _storage.saveTokens(accessToken: accessToken, refreshToken: refreshToken),
      _storage.saveUser(userId: userMap['id'] as String, email: userMap['email'] as String),
    ]);
    await _storage.debugCheckToken();

    return User(
      id: userMap['id'] as String,
      email: userMap['email'] as String,
      accessToken: accessToken,
      refreshToken: refreshToken,
    );
  }
}
