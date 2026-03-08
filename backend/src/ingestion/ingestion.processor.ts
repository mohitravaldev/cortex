import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { EmbeddingService } from '../ai/embedding.service';
import { ILlmProvider, LLM_PROVIDER_TOKEN } from '../ai/providers/llm-provider.interface';

export interface IngestionJobData {
  objectType: 'note';
  objectId: string;
}

/** 500-word chunks, 100-word overlap → 400-word step between chunk starts */
export const CHUNK_WORDS = 500;
export const OVERLAP_WORDS = 100;

@Processor('ingestion')
export class IngestionProcessor extends WorkerHost {
  private readonly logger = new Logger(IngestionProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
    @Inject(LLM_PROVIDER_TOKEN) private readonly llmProvider: ILlmProvider,
  ) {
    super();
  }

  async process(job: Job<IngestionJobData>): Promise<void> {
    const { objectId } = job.data;
    this.logger.log(`Processing ingestion job ${job.id} — note:${objectId}`);

    // Step 1: Fetch note text + run vision OCR on any base64 attachments
    const processedText = await this.fetchText(objectId);

    // Step 2: Chunk text (word-based, 500-word chunks, 100-word overlap)
    const chunks = this.chunkText(processedText);
    this.logger.debug(`${chunks.length} chunks for note:${objectId}`);

    let embedded = 0;
    let skipped = 0;

    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < chunks.length; i++) {
        await job.updateProgress(Math.floor((i / chunks.length) * 100));

        const chunk = chunks[i];
        const chunkHash = this.hashChunk(chunk);

        // Idempotency: skip if chunk text is unchanged since last ingestion
        const existing = await tx.vector.findFirst({
          where: { objectType: 'note', objectId, chunkIndex: i },
          select: { chunkHash: true },
        });

        if (existing?.chunkHash === chunkHash) {
          skipped++;
          continue;
        }

        // Generate embedding via ILlmProvider (1536-dim vector)
        const embedding = await this.embeddingService.embed(chunk);
        const vectorLiteral = this.embeddingService.formatVector(embedding);

        // Upsert — ON CONFLICT (objectType, objectId, chunkIndex) DO UPDATE
        await tx.$executeRawUnsafe(
          `
          INSERT INTO vectors (id, "objectType", "objectId", "chunkIndex", "chunkHash", embedding, text)
          VALUES (gen_random_uuid()::text, $1, $2, $3, $4, $5::vector, $6)
          ON CONFLICT ("objectType", "objectId", "chunkIndex") DO UPDATE
            SET "chunkHash" = EXCLUDED."chunkHash",
                embedding   = EXCLUDED.embedding,
                text        = EXCLUDED.text
          `,
          'note',
          objectId,
          i,
          chunkHash,
          vectorLiteral,
          chunk,
        );

        // Keep the typed FK in sync (raw SQL cannot reference Prisma relations)
        await tx.vector.updateMany({
          where: { objectType: 'note', objectId, chunkIndex: i },
          data: { noteId: objectId },
        });

        embedded++;
      }

      // Remove stale chunks whose indices are beyond the new chunk count.
      if (chunks.length > 0) {
        await tx.vector.deleteMany({
          where: { objectType: 'note', objectId, chunkIndex: { gte: chunks.length } },
        });
      } else {
        await tx.vector.deleteMany({ where: { objectType: 'note', objectId } });
      }
    });

    this.logger.log(
      `Ingestion complete — note:${objectId} ` +
        `[${chunks.length} chunks: ${embedded} embedded, ${skipped} skipped]`,
    );
  }

  // ─── Step 1: Fetch + OCR ──────────────────────────────────────────────────

  /**
   * Build the full indexable text for a note:
   *   1. title + body (plain text)
   *   2. For each attachment that carries base64 `data` and a `mimeType`,
   *      call Gemini Vision to extract text and append it to the corpus.
   *
   * Attachment OCR is skipped if the active LLM provider does not implement
   * `visionOcr` (e.g. OpenAI adapter without vision enabled).
   */
  async fetchText(objectId: string): Promise<string> {
    const note = await this.prisma.note.findUnique({
      where: { id: objectId },
      select: { title: true, body: true, attachments: true },
    });
    if (!note) throw new Error(`Note not found: ${objectId}`);

    let text = `${note.title}\n\n${note.body}`;

    if (this.llmProvider.visionOcr) {
      const attachments = Array.isArray(note.attachments) ? note.attachments : [];

      for (const raw of attachments) {
        const att = raw as Record<string, unknown>;
        const base64Data = att['data'] as string | undefined;
        const mimeType = att['mimeType'] as string | undefined;
        const filename = att['filename'] as string | undefined;

        if (!base64Data || !mimeType) {
          this.logger.warn(
            `Skipping attachment "${filename}" — missing ${!base64Data ? 'data' : 'mimeType'}`,
          );
          continue;
        }

        try {
          this.logger.log(`Vision OCR on attachment: ${filename ?? 'unknown'}`);
          const ocrText = await this.llmProvider.visionOcr(base64Data, mimeType);
          if (ocrText.trim()) {
            text += `\n\n[Attachment: ${filename ?? 'file'}]\n${ocrText.trim()}`;
          }
        } catch (err) {
          this.logger.warn(`Vision OCR failed for ${filename}: ${err}`);
        }
      }
    }

    return text;
  }

  // ─── Chunker ──────────────────────────────────────────────────────────────

  chunkText(text: string, chunkWords = CHUNK_WORDS, overlapWords = OVERLAP_WORDS): string[] {
    if (overlapWords >= chunkWords) {
      throw new RangeError('overlapWords must be less than chunkWords');
    }

    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const step = chunkWords - overlapWords;
    const chunks: string[] = [];
    let start = 0;

    while (start < words.length) {
      const end = Math.min(start + chunkWords, words.length);
      chunks.push(words.slice(start, end).join(' '));
      if (end >= words.length) break;
      start += step;
    }

    return chunks;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  hashChunk(text: string): string {
    return createHash('sha256').update(text, 'utf8').digest('hex');
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.log(`Job ${job.id} completed`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job, error: Error): void {
    this.logger.error(`Job ${job.id} failed: ${error.message}`);
  }
}
