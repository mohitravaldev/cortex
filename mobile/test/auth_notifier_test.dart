import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mockito/mockito.dart';
import 'package:mockito/annotations.dart';
import 'package:cortex/models/user.dart';
import 'package:cortex/services/auth_service.dart';
import 'package:cortex/services/api_service.dart';
import 'package:cortex/services/storage_service.dart';
import 'package:cortex/providers/auth_provider.dart';

@GenerateMocks([AuthService, ApiService, StorageService])
import 'auth_notifier_test.mocks.dart';

void main() {
  late MockAuthService mockAuthService;
  late MockApiService mockApiService;
  late MockStorageService mockStorageService;

  setUp(() {
    mockAuthService = MockAuthService();
    mockApiService = MockApiService();
    mockStorageService = MockStorageService();
  });

  ProviderContainer makeContainer() {
    return ProviderContainer(
      overrides: [
        authServiceProvider.overrideWithValue(mockAuthService),
        apiServiceProvider.overrideWithValue(mockApiService),
        storageServiceProvider.overrideWithValue(mockStorageService),
      ],
    );
  }

  group('AuthNotifier', () {
    const testUser = User(
      id: 'user-1',
      email: 'test@example.com',
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
    );

    test('build() restores session on start', () async {
      when(mockAuthService.restoreSession())
          .thenAnswer((_) async => testUser);

      final container = makeContainer();
      addTearDown(container.dispose);

      final state = await container.read(authNotifierProvider.future);
      expect(state, equals(testUser));
      verify(mockAuthService.restoreSession()).called(1);
    });

    test('build() returns null when no session', () async {
      when(mockAuthService.restoreSession()).thenAnswer((_) async => null);

      final container = makeContainer();
      addTearDown(container.dispose);

      final state = await container.read(authNotifierProvider.future);
      expect(state, isNull);
    });

    test('login() updates state to user on success', () async {
      when(mockAuthService.restoreSession()).thenAnswer((_) async => null);
      when(mockAuthService.login('test@example.com', 'password123'))
          .thenAnswer((_) async => testUser);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(authNotifierProvider.future);
      await container
          .read(authNotifierProvider.notifier)
          .login('test@example.com', 'password123');

      final state = await container.read(authNotifierProvider.future);
      expect(state?.email, 'test@example.com');
    });

    test('login() sets error state on failure', () async {
      when(mockAuthService.restoreSession()).thenAnswer((_) async => null);
      when(mockAuthService.login(any, any))
          .thenThrow(Exception('Invalid credentials'));

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(authNotifierProvider.future);
      await container
          .read(authNotifierProvider.notifier)
          .login('bad@example.com', 'wrong');

      final notifier = container.read(authNotifierProvider);
      expect(notifier.hasError, isTrue);
    });

    test('logout() sets state to null', () async {
      when(mockAuthService.restoreSession())
          .thenAnswer((_) async => testUser);
      when(mockAuthService.logout()).thenAnswer((_) async {});

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(authNotifierProvider.future);
      await container.read(authNotifierProvider.notifier).logout();

      final state = await container.read(authNotifierProvider.future);
      expect(state, isNull);
    });
  });
}
