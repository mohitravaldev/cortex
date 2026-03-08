import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EmbeddingService } from '../embedding.service';
import { IVectorAdapter, VectorRow } from './vector-adapter.interface';

@Injectable()
export class PgVectorAdapter implements IVectorAdapter {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
  ) {}

  async search(queryVector: number[], topK: number): Promise<VectorRow[]> {
    const vectorLiteral = this.embeddingService.formatVector(queryVector);

    return this.prisma.$queryRawUnsafe<VectorRow[]>(
      `
      SELECT
        id,
        "objectType",
        "objectId",
        "chunkIndex",
        text,
        1 - (embedding <=> $1::vector) AS score
      FROM vectors
      ORDER BY embedding <=> $1::vector
      LIMIT $2
      `,
      vectorLiteral,
      topK,
    );
  }
}
