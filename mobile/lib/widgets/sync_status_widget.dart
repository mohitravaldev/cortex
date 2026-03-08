import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';

import '../providers/sync_provider.dart';

/// Thin bar shown at the bottom of [NotesListScreen]'s AppBar.
///
/// Displays a spinner while syncing, a green/red cloud icon when done/failed,
/// and a human-readable "last synced X mins ago" timestamp.  Tapping triggers
/// a manual sync.
class SyncStatusWidget extends ConsumerWidget {
  const SyncStatusWidget({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final syncState = ref.watch(syncNotifierProvider);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => ref.read(syncNotifierProvider.notifier).sync(),
      child: Container(
        height: 28,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        color: _bgColor(syncState.status),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            _buildIcon(syncState.status),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                // displayMessage already encodes "Last synced X mins ago".
                syncState.displayMessage,
                style: TextStyle(
                  fontSize: 11,
                  color: _textColor(syncState.status),
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildIcon(SyncStatus status) {
    switch (status) {
      case SyncStatus.syncing:
        return const SizedBox(
          height: 12,
          width: 12,
          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.blue),
        );
      case SyncStatus.success:
        return const Icon(Icons.cloud_done_outlined,
            size: 14, color: Colors.green);
      case SyncStatus.error:
        return const Icon(Icons.cloud_off_outlined,
            size: 14, color: Colors.red);
      case SyncStatus.idle:
        return const Icon(Icons.cloud_outlined, size: 14, color: Colors.grey);
    }
  }

  Color _bgColor(SyncStatus status) {
    switch (status) {
      case SyncStatus.syncing:
        return Colors.blue.shade50;
      case SyncStatus.success:
        return Colors.green.shade50;
      case SyncStatus.error:
        return Colors.red.shade50;
      case SyncStatus.idle:
        return Colors.transparent;
    }
  }

  Color _textColor(SyncStatus status) {
    switch (status) {
      case SyncStatus.syncing:
        return Colors.blue.shade700;
      case SyncStatus.success:
        return Colors.green.shade700;
      case SyncStatus.error:
        return Colors.red.shade700;
      case SyncStatus.idle:
        return Colors.grey;
    }
  }
}
