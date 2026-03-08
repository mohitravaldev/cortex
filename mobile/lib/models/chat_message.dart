import 'package:freezed_annotation/freezed_annotation.dart';

part 'chat_message.freezed.dart';
part 'chat_message.g.dart';

enum MessageRole { user, assistant }

@freezed
class ChatSource with _$ChatSource {
  const factory ChatSource({
    required String objectType,
    required String objectId,
    required int chunkIndex,
    required double score,
  }) = _ChatSource;

  factory ChatSource.fromJson(Map<String, dynamic> json) => _$ChatSourceFromJson(json);
}

@freezed
class ChatMessage with _$ChatMessage {
  const factory ChatMessage({
    required String id,
    required MessageRole role,
    required String content,
    @Default([]) List<ChatSource> sources,
    required DateTime timestamp,
    @Default(false) bool isLoading,
  }) = _ChatMessage;

  factory ChatMessage.fromJson(Map<String, dynamic> json) => _$ChatMessageFromJson(json);
}
