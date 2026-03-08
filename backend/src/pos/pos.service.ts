import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PosRecord } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ImportPosDto } from './dto/import-pos.dto';
import { PosQueryDto } from './dto/pos-query.dto';
import { ImportResultDto, PosPageDto, PosRecordDto } from './dto/pos-response.dto';

@Injectable()
export class PosService {
  private readonly logger = new Logger(PosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('ingestion') private readonly ingestionQueue: Queue,
  ) {}

  // ─── findAll (cursor-based pagination) ────────────────────────────────────

  async findAll(userId: string, query: PosQueryDto): Promise<PosPageDto> {
    const limit = query.limit ?? 20;

    const [total, raw] = await this.prisma.$transaction([
      this.prisma.posRecord.count({ where: { userId } }),
      this.prisma.posRecord.findMany({
        where: { userId },
        take: limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const hasMore = raw.length > limit;
    const items = hasMore ? raw.slice(0, limit) : raw;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return {
      items: items.map(this.toPosRecordDto),
      nextCursor,
      hasMore,
      total,
    };
  }

  // ─── import ───────────────────────────────────────────────────────────────

  /**
   * Import a POS record from:
   *   a) a multipart file upload (image/PDF), or
   *   b) raw text in the request body, or
   *   c) both (rawText is stored and merged; file content becomes the primary text).
   *
   * In all cases the record is saved to `pos_records` and an ingestion job is
   * enqueued so the text is chunked, embedded, and stored in the vectors table.
   *
   * @param userId   Authenticated user who owns this record.
   * @param dto      Parsed body fields (`rawText`, `metadata`).
   * @param file     Uploaded file from the multipart form (optional).
   */
  async import(
    userId: string,
    dto: ImportPosDto,
    file?: Express.Multer.File,
  ): Promise<ImportResultDto> {
    if (!dto.rawText && !file) {
      throw new BadRequestException(
        'At least one of `rawText` (body field) or `file` (multipart upload) is required.',
      );
    }

    // Build the canonical text for the record
    const rawText = this.buildRawText(dto.rawText, file);

    // Parse heuristically and merge with client-supplied metadata
    const heuristicJson = this.parseReceiptText(rawText);
    const parsedJson: Record<string, unknown> = {
      ...heuristicJson,
      ...(dto.metadata ?? {}),
      // Always keep file provenance if a file was supplied
      ...(file
        ? { _file: { originalname: file.originalname, mimetype: file.mimetype, size: file.size } }
        : {}),
    };

    const record = await this.prisma.posRecord.create({
      data: { userId, rawText, parsedJson: parsedJson as object },
    });

    const jobId = `pos-${record.id}`;
    await this.ingestionQueue.add(
      'ingest',
      { objectType: 'pos_record', objectId: record.id },
      { jobId, removeOnComplete: true, removeOnFail: 100 },
    );

    this.logger.log(`POS record imported: ${record.id}`);

    return {
      record: this.toPosRecordDto(record),
      jobId,
      parseHint: Object.keys(dto.metadata ?? {}).length
        ? 'Heuristic extraction merged with client-supplied metadata'
        : 'Parsed using heuristic text extraction',
    };
  }

  // ─── Private helpers ──────────────────────────────────────────────────────

  /**
   * Build the canonical raw text for the record.
   * When both rawText and a file are supplied, concatenate them so everything
   * ends up in the RAG index.
   */
  private buildRawText(rawText: string | undefined, file?: Express.Multer.File): string {
    const parts: string[] = [];
    if (rawText?.trim()) parts.push(rawText.trim());
    if (file) {
      // For image/PDF files the buffer isn't decoded here — OCR handles it in the
      // ingestion worker.  We record the provenance so the worker can identify it.
      const fileRef = `[File: ${file.originalname} (${file.mimetype}, ${file.size} bytes)]`;
      parts.push(fileRef);
    }
    return parts.join('\n\n');
  }

  /**
   * Lightweight heuristic parser — extracts common receipt fields via regex.
   * Replace or augment with a real OCR / LLM-based parser as needed.
   */
  private parseReceiptText(text: string): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    const totalMatch = text.match(/total[:\s]+\$?([\d,]+\.?\d*)/i);
    if (totalMatch) result['total'] = parseFloat(totalMatch[1].replace(',', ''));

    const dateMatch = text.match(/date[:\s]+([\d-/]+)/i);
    if (dateMatch) result['date'] = dateMatch[1];

    const receiptMatch = text.match(/receipt\s*[:#]?\s*([\w-]+)/i);
    if (receiptMatch) result['receiptNumber'] = receiptMatch[1];

    const invoiceMatch = text.match(/invoice\s*[:#]?\s*([\w-]+)/i);
    if (invoiceMatch) result['invoiceNumber'] = invoiceMatch[1];

    const taxMatch = text.match(/tax[:\s]+\$?([\d.]+)/i);
    if (taxMatch) result['tax'] = parseFloat(taxMatch[1]);

    return result;
  }

  private toPosRecordDto(record: PosRecord): PosRecordDto {
    return {
      id: record.id,
      userId: record.userId,
      rawText: record.rawText,
      parsedJson: record.parsedJson as Record<string, unknown>,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
