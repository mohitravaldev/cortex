// Run `dart run build_runner build --delete-conflicting-outputs` before running
// tests to generate the required mock files.

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mockito/annotations.dart';
import 'package:mockito/mockito.dart';
import 'package:cortex/db/app_database.dart';
import 'package:cortex/models/chat_message.dart';
import 'package:cortex/providers/auth_provider.dart';
import 'package:cortex/providers/chat_provider.dart';
import 'package:cortex/services/api_service.dart';
import 'package:cortex/services/auth_service.dart';
import 'package:cortex/services/storage_service.dart';

@GenerateMocks([ApiService, AuthService, StorageService, AppDatabase])
import 'chat_notifier_test.mocks.dart';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

final _mockQueryResponse = {
  'answer': 'Revenue was &lt;b&gt;\$4,510.50&lt;/b&gt;.',
  'sources': [
    {
      'objectType': 'note',
      'objectId': 'note-1',
      'chunkIndex': 0,
      'score': 0.92,
    }
  ],
  'page': 1,
  'pageSize': 8,
  'totalSources': 1,
};

// ─── Test setup ───────────────────────────────────────────────────────────────

void main() {
  late MockApiService mockApi;
  late MockAuthService mockAuth;
  late MockStorageService mockStorage;
  late MockAppDatabase mockDb;

  setUp(() {
    mockApi = MockApiService();
    mockAuth = MockAuthService();
    mockStorage = MockStorageService();
    mockDb = MockAppDatabase();

    // Default DB stubs.
    when(mockDb.getAllChatMessages()).thenAnswer((_) async => []);
    when(mockDb.insertChatMessage(any)).thenAnswer((_) async {});
    when(mockDb.clearChatMessages()).thenAnswer((_) async {});

    when(mockAuth.restoreSession()).thenAnswer((_) async => null);
  });

  ProviderContainer makeContainer() {
    return ProviderContainer(
      overrides: [
        apiServiceProvider.overrideWithValue(mockApi),
        authServiceProvider.overrideWithValue(mockAuth),
        storageServiceProvider.overrideWithValue(mockStorage),
        databaseProvider.overrideWithValue(mockDb),
      ],
    );
  }

  // ─── build() ───────────────────────────────────────────────────────────────

  group('build()', () {
    test('initial state is an empty list', () {
      final container = makeContainer();
      addTearDown(container.dispose);

      expect(container.read(chatNotifierProvider), isEmpty);
    });

    test('loads persisted history from Drift on startup', () async {
      final container = makeContainer();
      addTearDown(container.dispose);

      // Flush the _loadHistory() microtask.
      await Future<void>.delayed(Duration.zero);

      verify(mockDb.getAllChatMessages()).called(1);
    });
  });

  // ─── sendMessage() ─────────────────────────────────────────────────────────

  group('sendMessage()', () {
    test('adds user message and assistant reply to state', () async {
      when(mockApi.query(
        question: 'What was revenue?',
        page: 1,
        pageSize: 8,
      )).thenAnswer((_) async => _mockQueryResponse);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('What was revenue?');

      final messages = container.read(chatNotifierProvider);
      expect(messages, hasLength(2));
      expect(messages.first.role, MessageRole.user);
      expect(messages.last.role, MessageRole.assistant);
      expect(messages.last.isLoading, isFalse);
    });

    test('assistant reply carries source citations', () async {
      when(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      )).thenAnswer((_) async => _mockQueryResponse);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('test?');

      final last = container.read(chatNotifierProvider).last;
      expect(last.sources, hasLength(1));
      expect(last.sources.first.objectType, 'note');
      expect(last.sources.first.score, closeTo(0.92, 0.001));
    });

    test('persists user message and assistant reply to Drift', () async {
      when(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      )).thenAnswer((_) async => _mockQueryResponse);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('hello?');

      // insertChatMessage called once for user msg, once for assistant msg.
      verify(mockDb.insertChatMessage(any)).called(2);
    });

    test('handles API error gracefully — shows error bubble', () async {
      when(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      )).thenThrow(Exception('Network timeout'));

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('test?');

      final messages = container.read(chatNotifierProvider);
      expect(messages.last.content, contains('Error'));
      expect(messages.last.isLoading, isFalse);
    });

    test('does not add any messages for blank input', () async {
      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('   ');

      expect(container.read(chatNotifierProvider), isEmpty);
      verifyNever(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      ));
    });

    test('loading stub is removed after API resolves', () async {
      when(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      )).thenAnswer((_) async => _mockQueryResponse);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('hi');

      final messages = container.read(chatNotifierProvider);
      expect(messages.any((m) => m.isLoading), isFalse);
    });
  });

  // ─── clearHistory() ────────────────────────────────────────────────────────

  group('clearHistory()', () {
    test('empties state and deletes Drift records', () async {
      when(mockApi.query(
        question: anyNamed('question'),
        page: anyNamed('page'),
        pageSize: anyNamed('pageSize'),
      )).thenAnswer((_) async => _mockQueryResponse);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container
          .read(chatNotifierProvider.notifier)
          .sendMessage('hello');

      await container.read(chatNotifierProvider.notifier).clearHistory();

      expect(container.read(chatNotifierProvider), isEmpty);
      verify(mockDb.clearChatMessages()).called(1);
    });
  });
}
