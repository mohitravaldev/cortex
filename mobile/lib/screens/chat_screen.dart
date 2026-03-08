import 'package:flutter/material.dart';
import 'package:hooks_riverpod/hooks_riverpod.dart';
import 'package:flutter_hooks/flutter_hooks.dart';
import '../models/chat_message.dart';
import '../providers/chat_provider.dart';

class ChatScreen extends HookConsumerWidget {
  const ChatScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final messages = ref.watch(chatNotifierProvider);
    final inputCtrl = useTextEditingController();
    final scrollCtrl = useScrollController();

    useEffect(() {
      if (scrollCtrl.hasClients && messages.isNotEmpty) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          scrollCtrl.animateTo(
            scrollCtrl.position.maxScrollExtent,
            duration: const Duration(milliseconds: 300),
            curve: Curves.easeOut,
          );
        });
      }
      return null;
    }, [messages.length]);

    Future<void> send() async {
      final q = inputCtrl.text.trim();
      if (q.isEmpty) return;
      inputCtrl.clear();
      await ref.read(chatNotifierProvider.notifier).sendMessage(q);
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Ask AI'),
        actions: [
          IconButton(
            icon: const Icon(Icons.delete_sweep_outlined),
            tooltip: 'Clear chat',
            onPressed: () =>
                ref.read(chatNotifierProvider.notifier).clearHistory(),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: messages.isEmpty
                ? const _EmptyState()
                : ListView.builder(
                    controller: scrollCtrl,
                    padding: const EdgeInsets.all(16),
                    itemCount: messages.length,
                    itemBuilder: (context, i) =>
                        _MessageBubble(message: messages[i]),
                  ),
          ),
          const Divider(height: 1),
          _InputBar(ctrl: inputCtrl, onSend: send),
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.chat_bubble_outline, size: 80, color: Colors.grey),
          SizedBox(height: 16),
          Text('Ask anything about your notes & records',
              style: TextStyle(color: Colors.grey)),
        ],
      ),
    );
  }
}

class _InputBar extends HookWidget {
  final TextEditingController ctrl;
  final VoidCallback onSend;

  const _InputBar({required this.ctrl, required this.onSend});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          children: [
            Expanded(
              child: TextField(
                controller: ctrl,
                onSubmitted: (_) => onSend(),
                decoration: InputDecoration(
                  hintText: 'Ask a question...',
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16, vertical: 10),
                ),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: onSend,
              style: FilledButton.styleFrom(
                shape: const CircleBorder(),
                padding: const EdgeInsets.all(14),
              ),
              child: const Icon(Icons.send),
            ),
          ],
        ),
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  final ChatMessage message;

  const _MessageBubble({required this.message});

  @override
  Widget build(BuildContext context) {
    final isUser = message.role == MessageRole.user;
    final colorScheme = Theme.of(context).colorScheme;

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment:
            isUser ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment:
                isUser ? MainAxisAlignment.end : MainAxisAlignment.start,
            children: [
              if (!isUser)
                CircleAvatar(
                  radius: 14,
                  backgroundColor: colorScheme.primaryContainer,
                  child: const Icon(Icons.auto_awesome, size: 16),
                ),
              const SizedBox(width: 8),
              Flexible(
                child: Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: isUser
                        ? colorScheme.primaryContainer
                        : colorScheme.surfaceVariant,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: message.isLoading
                      ? const SizedBox(
                          height: 16,
                          width: 40,
                          child: LinearProgressIndicator(),
                        )
                      : SelectableText(message.content),
                ),
              ),
              const SizedBox(width: 8),
              if (isUser)
                CircleAvatar(
                  radius: 14,
                  backgroundColor: colorScheme.secondaryContainer,
                  child: const Icon(Icons.person, size: 16),
                ),
            ],
          ),

          // ─── Source citations (collapsible)
          if (!isUser && message.sources.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(left: 36, top: 4),
              child: _SourceCitations(sources: message.sources),
            ),
        ],
      ),
    );
  }
}

class _SourceCitations extends StatefulWidget {
  final List<ChatSource> sources;

  const _SourceCitations({required this.sources});

  @override
  State<_SourceCitations> createState() => _SourceCitationsState();
}

class _SourceCitationsState extends State<_SourceCitations> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GestureDetector(
          onTap: () => setState(() => _expanded = !_expanded),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '${widget.sources.length} source${widget.sources.length > 1 ? 's' : ''}',
                style: const TextStyle(fontSize: 12, color: Colors.grey),
              ),
              Icon(
                _expanded ? Icons.expand_less : Icons.expand_more,
                size: 16,
                color: Colors.grey,
              ),
            ],
          ),
        ),
        if (_expanded)
          ...widget.sources.map((s) => Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    border: Border.all(color: Colors.grey.shade200),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    '${s.objectType} · chunk ${s.chunkIndex} · score ${s.score.toStringAsFixed(2)}',
                    style:
                        const TextStyle(fontSize: 11, color: Colors.grey),
                  ),
                ),
              )),
      ],
    );
  }
}
