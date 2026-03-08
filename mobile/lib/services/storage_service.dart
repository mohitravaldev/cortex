import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

class StorageService {
  static const _secureStorage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  static const _keyAccessToken = 'access_token';
  static const _keyRefreshToken = 'refresh_token';
  static const _keyUserId = 'user_id';
  static const _keyUserEmail = 'user_email';

  // ─── Low-level read/write (SharedPreferences on Windows, SecureStorage elsewhere)

  // Web and Windows fall back to SharedPreferences — kIsWeb is checked first
  // so Platform.isWindows (dart:io) is never evaluated in a browser context.
  static bool get _useSharedPrefs => kIsWeb || Platform.isWindows;

  Future<void> _write(String key, String value) async {
    if (_useSharedPrefs) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(key, value);
    } else {
      await _secureStorage.write(key: key, value: value);
    }
  }

  Future<String?> _read(String key) async {
    if (_useSharedPrefs) {
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString(key);
    } else {
      return _secureStorage.read(key: key);
    }
  }

  Future<void> _deleteAll() async {
    if (_useSharedPrefs) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.clear();
    } else {
      await _secureStorage.deleteAll();
    }
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await Future.wait([
      _write(_keyAccessToken, accessToken),
      _write(_keyRefreshToken, refreshToken),
    ]);
  }

  Future<void> saveUser({
    required String userId,
    required String email,
  }) async {
    await Future.wait([
      _write(_keyUserId, userId),
      _write(_keyUserEmail, email),
    ]);
  }

  Future<String?> getAccessToken() => _read(_keyAccessToken);
  Future<String?> getRefreshToken() => _read(_keyRefreshToken);
  Future<String?> getUserId() => _read(_keyUserId);
  Future<String?> getUserEmail() => _read(_keyUserEmail);

  Future<void> debugCheckToken() async {
    final token = await _read(_keyAccessToken);
    print('SAVED TOKEN CHECK: $token');
  }

  Future<void> clearAll() => _deleteAll();
}
