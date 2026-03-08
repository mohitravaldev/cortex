import { Inject, Injectable, Logger } from '@nestjs/common';
import { ILlmProvider, LLM_PROVIDER_TOKEN } from './providers/llm-provider.interface';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(@Inject(LLM_PROVIDER_TOKEN) private readonly llmProvider: ILlmProvider) {}

  async embed(text: string): Promise<number[]> {
    if (!text.trim()) {
      throw new Error('Cannot embed empty text');
    }
    this.logger.debug(`Generating embedding for text of length ${text.length}`);
    return this.llmProvider.embed(text);
  }

  /**
   * Format a number[] embedding vector as a Postgres-compatible vector literal.
   * Example: '[0.1, 0.2, ...]'
   */
  formatVector(embedding: number[]): string {
    return `[${embedding.join(',')}]`;
  }
}
