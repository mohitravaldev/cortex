import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:isolate';

import 'package:drift/drift.dart' show Value;
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../db/app_database.dart';
import '../models/note.dart';
import '../services/api_service.dart';
import 'auth_provider.dart';

// ─── Isolate helpers (top-level so Isolate.run can reference them) ────────────

/// Reads a file's bytes in a background isolate — keeps the UI thread free
/// for large attachments.
Future<List<int>> readFileBytesInIsolate(String filePath) =>
    Isolate.run(() => File(filePath).readAsBytesSync().toList());

/// Computes a per-chunk word-count breakdown in a background isolate.
Future<List<int>> computeChunkPreview(String text) => Isolate.run(() {
      const chunkWords = 500;
      const overlapWords = 100;
      const step = chunkWords - overlapWords;

      final words =
          text.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList();
      if (words.isEmpty) return <int>[];

      final counts = <int>[];
      var start = 0;
      while (start < words.length) {
        final end = (start + chunkWords).clamp(0, words.length);
        counts.add(end - start);
        if (end >= words.length) break;
        start += step;
      }
      return counts;
    });

// ─── DB row → model conversion ────────────────────────────────────────────────

List<Note> _rowsToNotes(List<NoteRow> rows) {
  return rows.map((r) {
    List<Map<String, dynamic>> attachments = [];
    try {
      final decoded = jsonDecode(r.attachments) as List?;
      attachments = decoded?.cast<Map<String, dynamic>>() ?? [];
    } catch (_) {}
    return Note(
      id: r.id,
      userId: r.userId,
      title: r.title,
      body: r.body,
      attachments: attachments,
      syncedAt: r.syncedAt,
    );
  }).toList();
}

// ─── API JSON helpers ─────────────────────────────────────────────────────────

/// Normalizes a single API note JSON map before passing to [Note.fromJson].
///
/// The generated [Note.fromJson] casts each attachment element as
/// `Map<String, dynamic>`. If the server has stored an attachment as a string
/// or another unexpected shape (e.g. from a previous sync-path bug), that cast
/// throws "type 'List<dynamic>' is not a subtype of type 'Map<String, dynamic>'".
/// This function filters out any non-Map items so the cast always succeeds.
Map<String, dynamic> _normalizeNoteJson(Map<String, dynamic> json) {
  final rawAtts = json['attachments'];
  if (rawAtts is! List) {
    return {...json, 'attachments': <Map<String, dynamic>>[]};
  }
  final safeAtts = rawAtts.whereType<Map<String, dynamic>>().toList();
  // Return the original map unchanged if nothing needed fixing.
  if (safeAtts.length == rawAtts.length) return json;
  return {...json, 'attachments': safeAtts};
}

/// Converts a list of raw API note maps into Drift companions.
///
/// Each note is normalized then parsed individually — one bad note skips
/// rather than crashing the whole batch.
List<NotesCompanion> _companionsFromApiData(
    List<Map<String, dynamic>> data) {
  final companions = <NotesCompanion>[];

  for (final raw in data) {
    try {
      final n = Note.fromJson(_normalizeNoteJson(raw));
      companions.add(NotesCompanion(
        id: Value(n.id),
        userId: Value(n.userId),
        title: Value(n.title),
        body: Value(n.body),
        attachments: Value(jsonEncode(n.attachments)),
        syncedAt: Value(n.syncedAt ?? DateTime.now()),
        localCreatedAt: Value(n.syncedAt ?? DateTime.now()),
      ));
    } catch (e) {
      debugPrint('[NotesNotifier] Skipping malformed note: $e');
    }
  }

  return companions;
}

// ─── Notifier ─────────────────────────────────────────────────────────────────

class NotesNotifier extends AsyncNotifier<List<Note>> {
  // Incremented on every build(). _syncFromApi captures its value at launch
  // and aborts if a newer build has started, preventing stale writes to state.
  int _generation = 0;

  @override
  Future<List<Note>> build() async {
    final gen = ++_generation;

    final db = ref.watch(databaseProvider);
    final user = await ref.watch(authNotifierProvider.future);
    if (user == null) return [];

    // 1. Return local Drift rows immediately (offline-first).
    final localRows = await db.getAllNotes(user.id);

    // 2. Kick off a silent background sync — does NOT block the UI.
    _syncFromApi(user.id, gen);

    return _rowsToNotes(localRows);
  }

  // ─── Internals ─────────────────────────────────────────────────────────────

  Future<void> _syncFromApi(String userId, int gen) async {
    try {
      final api = ref.read(apiServiceProvider);
      final db = ref.read(databaseProvider);

      final data = await api.getNotes();
      final companions = _companionsFromApiData(data);

      await db.upsertNotes(companions);

      // Abort if a newer build() has already taken over.
      if (_generation != gen) return;
      final updated = await db.getAllNotes(userId);
      state = AsyncValue.data(_rowsToNotes(updated));
    } catch (e, st) {
      debugPrint('[NotesNotifier] _syncFromApi error: $e\n$st');
      // Keep local state — do not overwrite with an error.
    }
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /// Explicit refresh: fetch from API → upsert Drift → reload state from Drift.
  Future<void> refresh() async {
    final user = await ref.read(authNotifierProvider.future);
    if (user == null) {
      state = const AsyncValue.data([]);
      return;
    }

    state = const AsyncValue.loading();

    try {
      final api = ref.read(apiServiceProvider);
      final db = ref.read(databaseProvider);

      final data = await api.getNotes();
      final companions = _companionsFromApiData(data);

      await db.upsertNotes(companions);

      final rows = await db.getAllNotes(user.id);
      state = AsyncValue.data(_rowsToNotes(rows));
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }

  /// Creates a note with a three-step flow:
  ///   1. Saves to Drift with a temporary local ID (instant, offline-safe).
  ///   2. Optimistically updates the UI state.
  ///   3. POSTs to the backend in the background; on success, replaces the
  ///      temp row with the server-assigned row.
  Future<Note> create({
    required String title,
    required String body,
    List<Map<String, dynamic>>? attachments,
  }) async {
    final db = ref.read(databaseProvider);
    final user = await ref.read(authNotifierProvider.future);
    final userId = user?.id ?? '';

    final tempId = 'local_${DateTime.now().millisecondsSinceEpoch}';
    final now = DateTime.now();

    // Step 1: persist locally.
    await db.upsertNote(NotesCompanion(
      id: Value(tempId),
      userId: Value(userId),
      title: Value(title),
      body: Value(body),
      attachments: Value(jsonEncode(attachments ?? [])),
      localCreatedAt: Value(now),
    ));

    final tempNote = Note(
      id: tempId,
      userId: userId,
      title: title,
      body: body,
      attachments: attachments ?? [],
    );

    // Step 2: optimistic UI.
    state = state.whenData((notes) => [tempNote, ...notes]);

    // Step 3: fire-and-forget backend POST.
    _postNoteToBackend(
      db: db,
      tempId: tempId,
      userId: userId,
      title: title,
      body: body,
      attachments: attachments,
      gen: _generation,
    );

    return tempNote;
  }

  void _postNoteToBackend({
    required AppDatabase db,
    required String tempId,
    required String userId,
    required String title,
    required String body,
    List<Map<String, dynamic>>? attachments,
    required int gen,
  }) async {
    try {
      final api = ref.read(apiServiceProvider);

      final data = await api.createNote(
        title: title,
        body: body,
        attachments: attachments,
      );
      // Normalize before parsing — the server response attachments array may
      // contain non-Map elements if the note was stored with a corrupt shape,
      // which would throw "List<dynamic> is not a subtype of Map<String, dynamic>"
      // inside the generated Note.fromJson.
      final serverNote = Note.fromJson(_normalizeNoteJson(data));

      // Replace temp Drift row with server row.
      await db.deleteNote(tempId);
      await db.upsertNote(NotesCompanion(
        id: Value(serverNote.id),
        userId: Value(userId),
        title: Value(serverNote.title),
        body: Value(serverNote.body),
        attachments: Value(jsonEncode(serverNote.attachments)),
        syncedAt: Value(DateTime.now()),
        localCreatedAt: Value(DateTime.now()),
      ));

      // Abort if a newer build() has already taken over.
      if (_generation != gen) return;
      state = state.whenData((notes) => notes.map((n) {
            if (n.id != tempId) return n;
            return serverNote.copyWith(syncedAt: DateTime.now());
          }).toList());
    } catch (e) {
      debugPrint('[NotesNotifier] _postNoteToBackend error: $e');
      // Note stays in Drift with tempId; the periodic sync will retry.
    }
  }

  /// Pushes a list of pending (offline) notes to the server, then refreshes.
  Future<Map<String, dynamic>> syncPending(
      List<Map<String, dynamic>> pending) async {
    final api = ref.read(apiServiceProvider);
    final result = await api.syncNotes(pending);
    await refresh();
    return result;
  }
}

final notesNotifierProvider = AsyncNotifierProvider<NotesNotifier, List<Note>>(
  NotesNotifier.new,
);
