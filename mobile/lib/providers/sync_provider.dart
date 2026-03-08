import 'dart:async';
import 'dart:convert';
import 'dart:isolate';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../db/app_database.dart';
import 'auth_provider.dart';
import 'notes_provider.dart';

// ─── State ────────────────────────────────────────────────────────────────────

enum SyncStatus { idle, syncing, success, error }

class SyncState {
  final SyncStatus status;

  /// Custom override message (e.g. error description). When null,
  /// [displayMessage] is computed from [status] and [lastSyncedAt].
  final String? message;
  final DateTime? lastSyncedAt;

  const SyncState({
    this.status = SyncStatus.idle,
    this.message,
    this.lastSyncedAt,
  });

  SyncState copyWith({
    SyncStatus? status,
    String? message,
    bool clearMessage = false,
    DateTime? lastSyncedAt,
  }) {
    return SyncState(
      status: status ?? this.status,
      message: clearMessage ? null : (message ?? this.message),
      lastSyncedAt: lastSyncedAt ?? this.lastSyncedAt,
    );
  }

  /// Human-readable status shown in [SyncStatusWidget].
  String get displayMessage {
    if (message != null) return message!;
    switch (status) {
      case SyncStatus.syncing:
        return 'Syncing…';
      case SyncStatus.success:
        if (lastSyncedAt != null) return 'Synced ${_timeAgo(lastSyncedAt!)}';
        return 'Synced';
      case SyncStatus.error:
        return 'Sync failed — tap to retry';
      case SyncStatus.idle:
        return lastSyncedAt != null
            ? 'Last synced ${_timeAgo(lastSyncedAt!)}'
            : 'Tap to sync';
    }
  }

  static String _timeAgo(DateTime dt) {
    final diff = DateTime.now().difference(dt);
    if (diff.inSeconds < 60) return 'just now';
    if (diff.inMinutes < 60) {
      final m = diff.inMinutes;
      return '$m min${m == 1 ? '' : 's'} ago';
    }
    if (diff.inHours < 24) {
      final h = diff.inHours;
      return '$h hr${h == 1 ? '' : 's'} ago';
    }
    final d = diff.inDays;
    return '$d day${d == 1 ? '' : 's'} ago';
  }
}

// ─── Serialise NoteRow list in a background isolate ───────────────────────────

/// Converts raw note-row maps to the pending-notes payload expected by
/// [ApiService.syncNotes].
///
/// Drift stores attachments as a JSON-encoded string in the `attachments`
/// column. This function decodes that string back into a list so the server
/// receives a proper JSON array, not a string literal.
///
/// Runs inside [Isolate.run] so JSON work doesn't block the UI thread.
List<Map<String, dynamic>> _serialisePendingNotes(
    List<Map<String, dynamic>> rawRows) {
  return rawRows
      .map((r) => {
            'id': r['id'],
            'title': r['title'],
            'body': r['body'],
            'attachments': jsonDecode(r['attachments'] as String) as List<dynamic>,
          })
      .toList();
}

// ─── Notifier ─────────────────────────────────────────────────────────────────

class SyncNotifier extends Notifier<SyncState> {
  Timer? _timer;

  @override
  SyncState build() {
    // Automatic background sync every 5 minutes.
    _timer = Timer.periodic(const Duration(minutes: 5), (_) => sync());
    ref.onDispose(() => _timer?.cancel());
    return const SyncState();
  }

  Future<void> sync() async {
    if (state.status == SyncStatus.syncing) return;

    state = state.copyWith(status: SyncStatus.syncing, clearMessage: true);

    try {
      final user = await ref.read(authNotifierProvider.future);
      if (user == null) {
        state = state.copyWith(status: SyncStatus.idle);
        return;
      }

      final db = ref.read(databaseProvider);

      // 1. Query Drift for offline-created notes (syncedAt IS NULL).
      final unsyncedRows = await db.getUnsyncedNotes(user.id);

      if (unsyncedRows.isNotEmpty) {
        // 2. Serialise in a background isolate (CPU: JSON decoding/encoding).
        final rawRows = unsyncedRows
            .map((r) => {
                  'id': r.id,
                  'title': r.title,
                  'body': r.body,
                  'attachments': r.attachments,
                })
            .toList();

        final pendingNotes =
            await Isolate.run(() => _serialisePendingNotes(rawRows));

        await ref
            .read(notesNotifierProvider.notifier)
            .syncPending(pendingNotes);
      }

      final now = DateTime.now();
      state = state.copyWith(
        status: SyncStatus.success,
        clearMessage: true,
        lastSyncedAt: now,
      );
    } catch (e) {
      state = state.copyWith(
        status: SyncStatus.error,
        message: 'Sync failed: ${e.toString()}',
      );
    }
  }
}

final syncNotifierProvider = NotifierProvider<SyncNotifier, SyncState>(
  SyncNotifier.new,
);
