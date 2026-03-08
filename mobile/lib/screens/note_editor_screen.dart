import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_hooks/flutter_hooks.dart';
import 'package:file_picker/file_picker.dart';
import 'package:go_router/go_router.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';

import '../models/note.dart';
import '../providers/notes_provider.dart';

class NoteEditorScreen extends HookConsumerWidget {
  /// Pass an existing [note] to edit; omit or pass null to create a new one.
  final Note? note;

  const NoteEditorScreen({super.key, this.note});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isEditing = note != null;

    final titleCtrl = useTextEditingController(text: note?.title ?? '');
    final bodyCtrl = useTextEditingController(text: note?.body ?? '');
    final attachments =
        useState<List<Map<String, dynamic>>>(note?.attachments ?? []);
    final isSaving = useState(false);
    final errorMsg = useState<String?>(null);

    // ─── Chunk preview ────────────────────────────────────────────────────────
    final chunkCounts = useState<List<int>>([]);
    final debounceTimer = useRef<Timer?>(null);

    useEffect(() {
      void listener() {
        debounceTimer.value?.cancel();
        debounceTimer.value = Timer(const Duration(milliseconds: 600), () async {
          final text = bodyCtrl.text;
          if (text.trim().isEmpty) {
            chunkCounts.value = [];
            return;
          }
          chunkCounts.value = await computeChunkPreview(text);
        });
      }

      bodyCtrl.addListener(listener);
      return () {
        debounceTimer.value?.cancel();
        bodyCtrl.removeListener(listener);
      };
    }, [bodyCtrl]);

    // ─── Actions ─────────────────────────────────────────────────────────────

    Future<void> pickFile() async {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
        // Web has no file-system path — bytes must be read eagerly by the picker.
        withData: kIsWeb,
        withReadStream: false,
      );
      if (result == null || result.files.isEmpty) return;

      final file = result.files.first;
      final List<int> bytes;
      if (kIsWeb) {
        if (file.bytes == null) return;
        bytes = file.bytes!;
      } else {
        if (file.path == null) return;
        // Read bytes in a background isolate — avoids UI jank on large files.
        bytes = await readFileBytesInIsolate(file.path!);
      }
      final mimeType = _mimeTypeFromFilename(file.name);

      attachments.value = [
        ...attachments.value,
        {
          'filename': file.name,
          'size': bytes.length,
          'mimeType': mimeType,
          // Base64-encoded content is sent to the server so the ingestion
          // worker can pass it to Gemini Vision for text extraction.
          'data': base64Encode(bytes),
        },
      ];
    }

    Future<void> save() async {
      if (titleCtrl.text.trim().isEmpty) {
        errorMsg.value = 'Title is required';
        return;
      }
      isSaving.value = true;
      errorMsg.value = null;
      try {
        await ref.read(notesNotifierProvider.notifier).create(
              title: titleCtrl.text.trim(),
              body: bodyCtrl.text.trim(),
              attachments: attachments.value,
            );
        if (context.mounted) context.pop();
      } catch (e) {
        errorMsg.value = 'Save failed: ${e.toString()}';
      } finally {
        isSaving.value = false;
      }
    }

    // ─── UI ──────────────────────────────────────────────────────────────────

    return Scaffold(
      appBar: AppBar(
        title: Text(isEditing ? 'Edit Note' : 'New Note'),
        actions: [
          TextButton(
            onPressed: isSaving.value ? null : save,
            child: isSaving.value
                ? const SizedBox(
                    height: 16,
                    width: 16,
                    child: CircularProgressIndicator(strokeWidth: 2))
                : const Text('Save'),
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // ─── Error banner
            if (errorMsg.value != null)
              Container(
                padding: const EdgeInsets.all(8),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(errorMsg.value!,
                    style: TextStyle(color: Colors.red.shade700)),
              ),

            // ─── Title field
            TextField(
              controller: titleCtrl,
              style: const TextStyle(
                  fontSize: 22, fontWeight: FontWeight.bold),
              decoration: const InputDecoration(
                hintText: 'Note title',
                border: InputBorder.none,
              ),
            ),
            const Divider(),

            // ─── Body
            Expanded(
              child: TextField(
                controller: bodyCtrl,
                maxLines: null,
                expands: true,
                textAlignVertical: TextAlignVertical.top,
                decoration: const InputDecoration(
                  hintText: 'Start writing…',
                  border: InputBorder.none,
                ),
              ),
            ),

            // ─── Chunk preview
            if (chunkCounts.value.isNotEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(
                  children: [
                    const Icon(Icons.auto_awesome_outlined,
                        size: 14, color: Colors.indigo),
                    const SizedBox(width: 4),
                    Text(
                      _chunkSummary(chunkCounts.value),
                      style: const TextStyle(
                          fontSize: 11, color: Colors.indigo),
                    ),
                  ],
                ),
              ),

            // ─── Attachment chips
            if (attachments.value.isNotEmpty) ...[
              const Divider(),
              const Text('Attachments',
                  style: TextStyle(fontWeight: FontWeight.bold)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: attachments.value.map((a) {
                  final name = a['filename'] as String? ?? '';
                  final kb =
                      ((a['size'] as int? ?? 0) / 1024).toStringAsFixed(1);
                  return Chip(
                    avatar: const Icon(Icons.attach_file, size: 14),
                    label: Text('$name · ${kb}KB',
                        style: const TextStyle(fontSize: 12)),
                    deleteIcon: const Icon(Icons.close, size: 16),
                    onDeleted: () {
                      attachments.value = attachments.value
                          .where((x) => x != a)
                          .toList();
                    },
                  );
                }).toList(),
              ),
            ],

            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: pickFile,
              icon: const Icon(Icons.attach_file),
              label: const Text('Attach file'),
            ),
          ],
        ),
      ),
    );
  }

  String _mimeTypeFromFilename(String filename) {
    final ext = filename.split('.').last.toLowerCase();
    const types = {
      'pdf': 'application/pdf',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'webp': 'image/webp',
    };
    return types[ext] ?? 'application/octet-stream';
  }

  String _chunkSummary(List<int> counts) {
    final total = counts.fold(0, (a, b) => a + b);
    final n = counts.length;
    if (n == 1) return '1 chunk · $total words';
    return '$n chunks · ~$total words — ready for AI indexing';
  }
}
