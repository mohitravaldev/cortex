// Run `dart run build_runner build --delete-conflicting-outputs` before running
// tests to generate the required mock files.

import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mockito/annotations.dart';
import 'package:mockito/mockito.dart';
import 'package:cortex/db/app_database.dart';
import 'package:cortex/models/note.dart';
import 'package:cortex/models/user.dart';
import 'package:cortex/providers/auth_provider.dart';
import 'package:cortex/providers/notes_provider.dart';
import 'package:cortex/services/api_service.dart';
import 'package:cortex/services/auth_service.dart';
import 'package:cortex/services/storage_service.dart';

@GenerateMocks([ApiService, AuthService, StorageService, AppDatabase])
import 'notes_notifier_test.mocks.dart';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const _testUser = User(
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
);

final _noteJson = {
  'id': 'note-1',
  'userId': 'user-1',
  'title': 'Test Note',
  'body': 'Body text',
  'attachments': <Map<String, dynamic>>[],
  'syncedAt': DateTime(2024).toIso8601String(),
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

    // Default DB stubs — return empty lists so background syncs don't error.
    when(mockDb.getAllNotes(any)).thenAnswer((_) async => []);
    when(mockDb.getUnsyncedNotes(any)).thenAnswer((_) async => []);
    when(mockDb.upsertNotes(any)).thenAnswer((_) async {});
    when(mockDb.upsertNote(any)).thenAnswer((_) async {});
    when(mockDb.deleteNote(any)).thenAnswer((_) async {});

    // Auth stub — used by NotesNotifier.build().
    when(mockAuth.restoreSession()).thenAnswer((_) async => _testUser);

    // API stub — background sync on build().
    when(mockApi.getNotes()).thenAnswer((_) async => []);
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
    test('loads from Drift on startup (offline-first)', () async {
      final container = makeContainer();
      addTearDown(container.dispose);

      final notes = await container.read(notesNotifierProvider.future);

      // Drift was queried.
      verify(mockDb.getAllNotes('user-1')).called(1);
      // Empty Drift → empty state.
      expect(notes, isEmpty);
    });

    test('returns empty list when user is not logged in', () async {
      when(mockAuth.restoreSession()).thenAnswer((_) async => null);

      final container = makeContainer();
      addTearDown(container.dispose);

      final notes = await container.read(notesNotifierProvider.future);
      expect(notes, isEmpty);
    });

    test('background sync calls api.getNotes() and upserts to Drift', () async {
      when(mockApi.getNotes()).thenAnswer((_) async => [_noteJson]);

      final container = makeContainer();
      addTearDown(container.dispose);

      // Wait for build + background sync to complete.
      await container.read(notesNotifierProvider.future);
      await Future<void>.delayed(Duration.zero);

      verify(mockApi.getNotes()).called(greaterThanOrEqualTo(1));
      verify(mockDb.upsertNotes(any)).called(greaterThanOrEqualTo(1));
    });
  });

  // ─── refresh() ─────────────────────────────────────────────────────────────

  group('refresh()', () {
    test('fetches from API and upserts into Drift', () async {
      when(mockApi.getNotes()).thenAnswer((_) async => [_noteJson]);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(notesNotifierProvider.future);
      await container.read(notesNotifierProvider.notifier).refresh();

      verify(mockApi.getNotes()).called(greaterThanOrEqualTo(1));
      verify(mockDb.upsertNotes(any)).called(greaterThanOrEqualTo(1));
    });

    test('sets error state when API throws', () async {
      when(mockApi.getNotes()).thenThrow(Exception('Network error'));

      final container = makeContainer();
      addTearDown(container.dispose);

      // Let build() succeed with the empty default stub.
      when(mockApi.getNotes()).thenAnswer((_) async => []);
      await container.read(notesNotifierProvider.future);

      // Now make the API fail.
      when(mockApi.getNotes()).thenThrow(Exception('Network error'));
      await container.read(notesNotifierProvider.notifier).refresh();

      expect(container.read(notesNotifierProvider).hasError, isTrue);
    });
  });

  // ─── create() ──────────────────────────────────────────────────────────────

  group('create()', () {
    test('saves to Drift immediately (optimistic local write)', () async {
      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(notesNotifierProvider.future);

      // Stub the background POST to return a server note.
      when(mockApi.createNote(
        title: 'Hello',
        body: 'World',
        attachments: null,
      )).thenAnswer((_) async => _noteJson);

      await container
          .read(notesNotifierProvider.notifier)
          .create(title: 'Hello', body: 'World');

      // Drift was written before the API was called.
      verify(mockDb.upsertNote(any)).called(greaterThanOrEqualTo(1));
    });

    test('adds note to state optimistically before API responds', () async {
      // Delay the API response so the state is checked before it resolves.
      final completer = Completer<Map<String, dynamic>>();
      when(mockApi.createNote(
        title: 'My Note',
        body: 'Content',
        attachments: null,
      )).thenAnswer((_) => completer.future);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(notesNotifierProvider.future);
      final createFuture = container
          .read(notesNotifierProvider.notifier)
          .create(title: 'My Note', body: 'Content');

      // State should already contain the optimistic note.
      final notes = container.read(notesNotifierProvider).value ?? [];
      expect(notes, hasLength(1));
      expect(notes.first.title, 'My Note');

      // Resolve the API and clean up.
      completer.complete(_noteJson);
      await createFuture;
      await Future<void>.delayed(Duration.zero);
    });

    test('replaces temp note with server note after successful POST', () async {
      when(mockApi.createNote(
        title: 'T',
        body: 'B',
        attachments: null,
      )).thenAnswer((_) async => _noteJson);

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(notesNotifierProvider.future);
      await container
          .read(notesNotifierProvider.notifier)
          .create(title: 'T', body: 'B');

      // Let the background POST complete.
      await Future<void>.delayed(Duration.zero);

      final notes = container.read(notesNotifierProvider).value ?? [];
      // The temp entry should be replaced by the server note-1.
      expect(notes.any((n) => n.id == 'note-1'), isTrue);
      expect(notes.any((n) => n.id.startsWith('local_')), isFalse);
    });

    test('keeps temp note in state when backend POST fails', () async {
      when(mockApi.createNote(
        title: 'Offline',
        body: 'Body',
        attachments: null,
      )).thenThrow(Exception('No internet'));

      final container = makeContainer();
      addTearDown(container.dispose);

      await container.read(notesNotifierProvider.future);
      await container
          .read(notesNotifierProvider.notifier)
          .create(title: 'Offline', body: 'Body');

      await Future<void>.delayed(Duration.zero);

      // Temp note should still be present (will be synced later).
      final notes = container.read(notesNotifierProvider).value ?? [];
      expect(notes.any((n) => n.id.startsWith('local_')), isTrue);
    });
  });
}
