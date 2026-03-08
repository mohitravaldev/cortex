import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../db/app_database.dart';
import '../models/chat_message.dart';
import '../services/api_service.dart';
import 'auth_provider.dart';

String _extractApiError(Object e) {
  if (e is DioException) {
    // Try to pull the message field out of the response body first.
    final data = e.response?.data;
    if (data is Map) {
      final msg = data['message'];
      if (msg is String && msg.isNotEmpty) return msg;
    }
    // Fall back to status-code hints.
    final status = e.response?.statusCode;
    if (status == 429) {
      return 'Gemini free tier quota exceeded. Please wait or upgrade your API plan.';
    }
    if (status == 401 || status == 403) return 'Session expired — please log in again.';
    if (status == 500) return 'Server error — please try again later.';
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.receiveTimeout) {
      return 'Request timed out. Check your connection.';
    }
    if (e.type == DioExceptionType.connectionError) {
      return 'Cannot reach server. Check your network.';
    }
  }
  return 'Something went wrong. Please try again.';
}

class ChatNotifier extends Notifier<List<ChatMessage>> {
  @override
  List<ChatMessage> build() => [];

  // ─── Drift persistence helpers ─────────────────────────────────────────────

  Future<void> _persistMessage(ChatMessage msg) async {
    if (msg.isLoading) return; // never persist transient stubs
    final db = ref.read(databaseProvider);
    await db.insertChatMessage(ChatMessagesCompanion(
      id: Value(msg.id),
      role: Value(msg.role == MessageRole.user ? 'user' : 'assistant'),
      content: Value(msg.content),
      sourcesJson: Value(
        jsonEncode(msg.sources.map((s) => s.toJson()).toList()),
      ),
      timestamp: Value(msg.timestamp),
    ));
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  Future<void> sendMessage(String question) async {
    if (question.trim().isEmpty) return;

    final now = DateTime.now();
    final userMsg = ChatMessage(
      id: '${now.millisecondsSinceEpoch}',
      role: MessageRole.user,
      content: question,
      timestamp: now,
    );

    final loadingId = '${now.millisecondsSinceEpoch}-loading';
    final loadingMsg = ChatMessage(
      id: loadingId,
      role: MessageRole.assistant,
      content: '',
      timestamp: now,
      isLoading: true,
    );

    state = [...state, userMsg, loadingMsg];
    await _persistMessage(userMsg);

    try {
      final api = ref.read(apiServiceProvider);
      final data = await api.query(question: question);

      final answer = data['answer'] as String;
      final sources = ((data['sources'] as List?) ?? [])
          .cast<Map<String, dynamic>>()
          .map((s) => ChatSource.fromJson(s))
          .toList();

      final assistantMsg = ChatMessage(
        id: '${DateTime.now().millisecondsSinceEpoch}',
        role: MessageRole.assistant,
        content: answer,
        sources: sources,
        timestamp: DateTime.now(),
      );

      // Replace the loading stub with the real reply.
      state = [
        ...state.where((m) => m.id != loadingId),
        assistantMsg,
      ];
      await _persistMessage(assistantMsg);
    } catch (e) {
      final errorMsg = ChatMessage(
        id: '${DateTime.now().millisecondsSinceEpoch}',
        role: MessageRole.assistant,
        content: _extractApiError(e),
        timestamp: DateTime.now(),
      );
      state = [
        ...state.where((m) => m.id != loadingId),
        errorMsg,
      ];
      await _persistMessage(errorMsg);
    }
  }

  Future<void> clearHistory() async {
    state = [];
    await ref.read(databaseProvider).clearChatMessages();
  }
}

final chatNotifierProvider = NotifierProvider<ChatNotifier, List<ChatMessage>>(
  ChatNotifier.new,
);
