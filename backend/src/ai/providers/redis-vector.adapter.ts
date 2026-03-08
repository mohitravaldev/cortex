import { Injectable, Logger } from '@nestjs/common';
import { IVectorAdapter, VectorRow } from './vector-adapter.interface';

/**
 * Stub Redis vector adapter.
 *
 * Set VECTOR_ADAPTER=redis in .env to activate this adapter.
 * A full implementation would use RedisSearch (RediSearch module) with
 * HNSW indexing and the FT.SEARCH command with vector range queries.
 *
 * This stub always returns an empty result set so the RAG pipeline
 * continues to function (returning an "I don't know" LLM response)
 * while the Redis integration is not yet implemented.
 */
@Injectable()
export class RedisVectorAdapter implements IVectorAdapter {
  private readonly logger = new Logger(RedisVectorAdapter.name);

  async search(_queryVector: number[], _topK: number): Promise<VectorRow[]> {
    this.logger.warn(
      'RedisVectorAdapter.search() called — Redis vector search is not yet implemented. ' +
        'Returning empty results. Switch to VECTOR_ADAPTER=pgvector for production use.',
    );
    return [];
  }
}
