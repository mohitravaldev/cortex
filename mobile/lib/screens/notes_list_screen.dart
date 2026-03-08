import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import '../providers/notes_provider.dart';
import '../providers/auth_provider.dart';
import '../widgets/sync_status_widget.dart';

class NotesListScreen extends ConsumerWidget {
  const NotesListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notesAsync = ref.watch(notesNotifierProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('My Notes'),
        actions: [
          IconButton(
            icon: const Icon(Icons.chat_bubble_outline),
            tooltip: 'Ask AI',
            onPressed: () => context.push('/chat'),
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Sign out',
            onPressed: () async {
              await ref.read(authNotifierProvider.notifier).logout();
              if (context.mounted) {
                context.go('/login');
              }
            },
          ),
        ],
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(28),
          child: SyncStatusWidget(),
        ),
      ),
      body: notesAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $err'),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(notesNotifierProvider.notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (notes) {
          if (notes.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.note_alt_outlined, size: 80, color: Colors.grey),
                  const SizedBox(height: 16),
                  const Text('No notes yet. Create your first!',
                      style: TextStyle(color: Colors.grey)),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(notesNotifierProvider.notifier).refresh(),
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: notes.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (context, i) {
                final note = notes[i];
                return Card(
                  child: ListTile(
                    title: Text(note.title,
                        maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(note.body,
                        maxLines: 2, overflow: TextOverflow.ellipsis),
                    trailing: Icon(
                      note.syncedAt != null
                          ? Icons.cloud_done_outlined
                          : Icons.cloud_off_outlined,
                      color: note.syncedAt != null ? Colors.green : Colors.grey,
                    ),
                    onTap: () => context.push('/note-editor', extra: note),
                  ),
                );
              },
            ),
          );
        },
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => context.push('/note-editor'),
        child: const Icon(Icons.add),
      ),
    );
  }
}
