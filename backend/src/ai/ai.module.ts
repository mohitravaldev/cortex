import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { EmbeddingService } from './embedding.service';
import { OpenAiAdapter } from './providers/openai.adapter';
import { GeminiAdapter } from './providers/gemini.adapter';
import { PgVectorAdapter } from './providers/pgvector.adapter';
import { RedisVectorAdapter } from './providers/redis-vector.adapter';
import { LLM_PROVIDER_TOKEN } from './providers/llm-provider.interface';
import { VECTOR_ADAPTER_TOKEN } from './providers/vector-adapter.interface';

const llmProviderFactory = {
  provide: LLM_PROVIDER_TOKEN,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const provider = configService.get<string>('LLM_PROVIDER', 'openai');
    if (provider === 'gemini') {
      return new GeminiAdapter(configService);
    }
    return new OpenAiAdapter(configService);
  },
};

const vectorAdapterFactory = {
  provide: VECTOR_ADAPTER_TOKEN,
  inject: [ConfigService, PgVectorAdapter, RedisVectorAdapter],
  useFactory: (
    configService: ConfigService,
    pgVectorAdapter: PgVectorAdapter,
    redisVectorAdapter: RedisVectorAdapter,
  ) => {
    const adapter = configService.get<string>('VECTOR_ADAPTER', 'pgvector');
    if (adapter === 'redis') {
      return redisVectorAdapter;
    }
    return pgVectorAdapter;
  },
};

@Module({
  providers: [
    AiService,
    EmbeddingService,
    OpenAiAdapter,
    GeminiAdapter,
    PgVectorAdapter,
    RedisVectorAdapter,
    llmProviderFactory,
    vectorAdapterFactory,
  ],
  controllers: [AiController],
  exports: [EmbeddingService, LLM_PROVIDER_TOKEN],
})
export class AiModule {}
