import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

// Native-only imports — guarded by kIsWeb at runtime and by conditional
// imports at compile time via the stub files below.
import 'connection/connection.dart'
    if (dart.library.js_interop) 'connection/connection_web.dart'
    if (dart.library.io) 'connection/connection_native.dart';

part 'app_database.g.dart';

// ─── Tables ───────────────────────────────────────────────────────────────────

/// @DataClassName prevents collision with the freezed Note / PosRecord /
/// ChatMessage model classes that live in lib/models/.
@DataClassName('NoteRow')
class Notes extends Table {
  TextColumn get id => text()();
  TextColumn get userId => text()();
  TextColumn get title => text()();
  TextColumn get body => text()();

  /// JSON-encoded list of attachment maps.
  TextColumn get attachments => text().withDefault(const Constant('[]'))();

  /// Null when the note has not yet been synced to the server.
  DateTimeColumn get syncedAt => dateTime().nullable()();
  DateTimeColumn get localCreatedAt =>
      dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('PosRecordRow')
class PosRecords extends Table {
  TextColumn get id => text()();
  TextColumn get userId => text()();
  TextColumn get rawText => text()();

  /// JSON-encoded parsed receipt fields from the backend.
  TextColumn get parsedJson => text().withDefault(const Constant('{}'))();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column> get primaryKey => {id};
}

@DataClassName('ChatMessageRow')
class ChatMessages extends Table {
  TextColumn get id => text()();

  /// 'user' | 'assistant'
  TextColumn get role => text()();
  TextColumn get content => text()();

  /// JSON-encoded list of RAG source citations.
  TextColumn get sourcesJson => text().withDefault(const Constant('[]'))();
  DateTimeColumn get timestamp => dateTime()();
  BoolColumn get isLoading => boolean().withDefault(const Constant(false))();

  @override
  Set<Column> get primaryKey => {id};
}

// ─── Database ─────────────────────────────────────────────────────────────────

@DriftDatabase(tables: [Notes, PosRecords, ChatMessages])
class AppDatabase extends _$AppDatabase {
  AppDatabase() : super(openConnection());

  /// Opens an in-memory database — for unit tests only (native platforms).
  AppDatabase.memory() : super(openInMemoryConnection());

  @override
  int get schemaVersion => 2;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) => m.createAll(),
        onUpgrade: (m, from, to) async {
          if (from < 2) await m.createTable(chatMessages);
        },
      );

  // ─── Notes ─────────────────────────────────────────────────────────────────

  Future<List<NoteRow>> getAllNotes(String userId) =>
      (select(notes)
            ..where((n) => n.userId.equals(userId))
            ..orderBy([(n) => OrderingTerm.desc(n.localCreatedAt)]))
          .get();

  /// Returns notes that have not been synced to the server yet
  /// (i.e. created/edited offline — syncedAt IS NULL).
  Future<List<NoteRow>> getUnsyncedNotes(String userId) =>
      (select(notes)
            ..where((n) => n.userId.equals(userId) & n.syncedAt.isNull()))
          .get();

  Future<void> upsertNote(NotesCompanion note) =>
      into(notes).insertOnConflictUpdate(note);

  Future<void> upsertNotes(List<NotesCompanion> items) =>
      batch((b) => b.insertAllOnConflictUpdate(notes, items));

  Future<void> deleteNote(String id) =>
      (delete(notes)..where((n) => n.id.equals(id))).go();

  // ─── POS records ───────────────────────────────────────────────────────────

  Future<List<PosRecordRow>> getAllPosRecords(String userId) =>
      (select(posRecords)
            ..where((r) => r.userId.equals(userId))
            ..orderBy([(r) => OrderingTerm.desc(r.createdAt)]))
          .get();

  Future<void> upsertPosRecord(PosRecordsCompanion record) =>
      into(posRecords).insertOnConflictUpdate(record);

  // ─── Chat messages ─────────────────────────────────────────────────────────

  Future<List<ChatMessageRow>> getAllChatMessages() =>
      (select(chatMessages)
            ..orderBy([(m) => OrderingTerm.asc(m.timestamp)]))
          .get();

  Future<void> insertChatMessage(ChatMessagesCompanion message) =>
      into(chatMessages).insert(message);

  Future<void> updateChatMessage(ChatMessagesCompanion message) =>
      (update(chatMessages)
            ..where((m) => m.id.equals(message.id.value)))
          .write(message);

  Future<void> deleteChatMessage(String id) =>
      (delete(chatMessages)..where((m) => m.id.equals(id))).go();

  Future<void> clearChatMessages() => delete(chatMessages).go();

  Future<void> clearAll() => transaction(() async {
        await delete(chatMessages).go();
        await delete(posRecords).go();
        await delete(notes).go();
      });
}


// ─── Riverpod provider ────────────────────────────────────────────────────────

final databaseProvider = Provider<AppDatabase>((ref) {
  final db = AppDatabase();
  ref.onDispose(db.close);
  return db;
});
