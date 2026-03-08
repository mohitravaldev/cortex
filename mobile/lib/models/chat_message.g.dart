// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'chat_message.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_$ChatSourceImpl _$$ChatSourceImplFromJson(Map<String, dynamic> json) =>
    _$ChatSourceImpl(
      objectType: json['objectType'] as String,
      objectId: json['objectId'] as String,
      chunkIndex: (json['chunkIndex'] as num).toInt(),
      score: (json['score'] as num).toDouble(),
    );

Map<String, dynamic> _$$ChatSourceImplToJson(_$ChatSourceImpl instance) =>
    <String, dynamic>{
      'objectType': instance.objectType,
      'objectId': instance.objectId,
      'chunkIndex': instance.chunkIndex,
      'score': instance.score,
    };

_$ChatMessageImpl _$$ChatMessageImplFromJson(Map<String, dynamic> json) =>
    _$ChatMessageImpl(
      id: json['id'] as String,
      role: $enumDecode(_$MessageRoleEnumMap, json['role']),
      content: json['content'] as String,
      sources: (json['sources'] as List<dynamic>?)
              ?.map((e) => ChatSource.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      timestamp: DateTime.parse(json['timestamp'] as String),
      isLoading: json['isLoading'] as bool? ?? false,
    );

Map<String, dynamic> _$$ChatMessageImplToJson(_$ChatMessageImpl instance) =>
    <String, dynamic>{
      'id': instance.id,
      'role': _$MessageRoleEnumMap[instance.role]!,
      'content': instance.content,
      'sources': instance.sources,
      'timestamp': instance.timestamp.toIso8601String(),
      'isLoading': instance.isLoading,
    };

const _$MessageRoleEnumMap = {
  MessageRole.user: 'user',
  MessageRole.assistant: 'assistant',
};
