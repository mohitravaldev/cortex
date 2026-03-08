import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Note, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { SyncNotesDto } from './dto/sync-notes.dto';
import { NotesQueryDto } from './dto/notes-query.dto';
import { NotePageDto, NoteDto, SyncResultDto, SyncMappingDto } from './dto/note-response.dto';

@Injectable()
export class NotesService {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue('ingestion') private readonly ingestionQueue: Queue,
  ) {}

  // ─── findAll (cursor-based pagination) ────────────────────────────────────

  async findAll(userId: string, query: NotesQueryDto): Promise<NotePageDto> {
    const limit = query.limit ?? 20;

    // Run count + page fetch in a single transaction (parallel queries)
    const [total, raw] = await this.prisma.$transaction([
      this.prisma.note.count({ where: { userId } }),
      this.prisma.note.findMany({
        where: { userId },
        // Fetch one extra to detect whether another page exists
        take: limit + 1,
        // Cursor: skip the cursor row itself, continue from the row after it
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        // Stable sort: most-recently-synced first; id breaks ties (deterministic)
        orderBy: [{ syncedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      }),
    ]);

    const hasMore = raw.length > limit;
    const items = hasMore ? raw.slice(0, limit) : raw;
    const nextCursor = hasMore ? items[items.length - 1].id : null;

    return {
      items: items.map(this.toNoteDto),
      nextCursor,
      hasMore,
      total,
    };
  }

  // ─── create ───────────────────────────────────────────────────────────────

  async create(userId: string, dto: CreateNoteDto): Promise<NoteDto> {
    // JSON round-trip ensures plain objects — class-transformer can produce
    // class instances whose properties Prisma's JSON serializer silently drops.
    const attachmentsJson = JSON.parse(
      JSON.stringify(dto.attachments ?? []),
    ) as Prisma.InputJsonValue[];

    const note = await this.prisma.note.create({
      data: {
        userId,
        title: dto.title,
        body: dto.body,
        attachments: attachmentsJson,
        syncedAt: new Date(),
      },
    });

    await this.enqueueIngestion(note.id);
    this.logger.log(`Note created: ${note.id}`);
    return this.toNoteDto(note);
  }

  // ─── sync (upsert by id, returns diff) ───────────────────────────────────

  /**
   * Batch-upsert notes from a mobile client and return a three-way diff so
   * the client can reconcile its local DB without a full re-fetch.
   *
   * Resolution rules (per item):
   *   • No `id` supplied           → CREATE  (brand-new offline note)
   *   • `id` not found on server   → CREATE  (treat as new; client may have stale data)
   *   • `id` found, client newer   → UPDATE  (overwrite server record)
   *   • `id` found, server newer   → UNCHANGED (skip; client should pull latest)
   *
   * "Newer" is determined by comparing `clientUpdatedAt` against `syncedAt`.
   * If `clientUpdatedAt` is absent, the item is always treated as newer (force-push).
   *
   * All DB writes run inside a single transaction; BullMQ jobs are enqueued
   * after the transaction commits to avoid orphaned jobs on rollback.
   */
  async sync(userId: string, dto: SyncNotesDto): Promise<SyncResultDto> {
    const syncedAt = new Date();

    const added: SyncMappingDto[] = [];
    const updated: NoteDto[] = [];
    const unchanged: string[] = [];
    // Collect IDs to enqueue after the transaction commits
    const toEnqueue: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.notes) {
        // JSON round-trip → plain objects safe for Prisma's Json serializer.
        const itemAttachments = JSON.parse(
          JSON.stringify(item.attachments ?? []),
        ) as Prisma.InputJsonValue[];

        // ── Does this note already exist on the server? ──────────────────────
        const existing = item.id
          ? await tx.note.findFirst({ where: { id: item.id, userId } })
          : null;

        if (existing) {
          // ── Conflict resolution ─────────────────────────────────────────────
          const clientTime = item.clientUpdatedAt ? new Date(item.clientUpdatedAt) : null;
          const serverTime = existing.syncedAt;
          const clientIsNewer = !serverTime || !clientTime || clientTime > serverTime;

          if (clientIsNewer) {
            const updatedNote = await tx.note.update({
              where: { id: existing.id },
              data: {
                title: item.title,
                body: item.body,
                attachments: itemAttachments,
                syncedAt,
              },
            });
            updated.push(this.toNoteDto(updatedNote));
            toEnqueue.push(updatedNote.id);
          } else {
            unchanged.push(existing.id);
          }
        } else {
          // ── Create new note ─────────────────────────────────────────────────
          const newNote = await tx.note.create({
            data: {
              userId,
              title: item.title,
              body: item.body,
              attachments: itemAttachments,
              syncedAt,
            },
          });
          added.push({ clientId: item.clientId, serverId: newNote.id });
          toEnqueue.push(newNote.id);
        }
      }
    });

    // Enqueue ingestion jobs after the transaction has committed
    await Promise.all(toEnqueue.map((id) => this.enqueueIngestion(id)));

    this.logger.log(
      `Sync complete — added:${added.length} updated:${updated.length} unchanged:${unchanged.length}`,
    );

    return { added, updated, unchanged, total: dto.notes.length };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private toNoteDto(note: Note): NoteDto {
    return {
      id: note.id,
      userId: note.userId,
      title: note.title,
      body: note.body,
      attachments: note.attachments as unknown[],
      syncedAt: note.syncedAt ? note.syncedAt.toISOString() : null,
    };
  }

  private async enqueueIngestion(noteId: string): Promise<void> {
    await this.ingestionQueue.add(
      'ingest',
      { objectType: 'note', objectId: noteId },
      // jobId deduplicates: re-syncing the same note replaces the pending job
      { jobId: `note-${noteId}`, removeOnComplete: true, removeOnFail: 100 },
    );
  }
}
