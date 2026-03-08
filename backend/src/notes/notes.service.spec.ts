import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { NotesService } from './notes.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { SyncNotesDto } from './dto/sync-notes.dto';
import { NotesQueryDto } from './dto/notes-query.dto';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const USER_ID = 'user-abc';

interface NoteFixture {
  id: string;
  userId: string;
  title: string;
  body: string;
  attachments: unknown[];
  syncedAt: Date;
}

function makeNote(overrides: Partial<NoteFixture> = {}): NoteFixture {
  return {
    id: 'note-1',
    userId: USER_ID,
    title: 'Test Note',
    body: 'Test body',
    attachments: [],
    syncedAt: new Date('2024-01-01T00:00:00Z'),
    ...overrides,
  };
}

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockPrisma = {
  note: {
    count: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(),
};

const mockQueue = {
  add: jest.fn(),
};

// ─── Test suite ───────────────────────────────────────────────────────────────

describe('NotesService', () => {
  let service: NotesService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotesService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: getQueueToken('ingestion'), useValue: mockQueue },
      ],
    }).compile();

    service = module.get<NotesService>(NotesService);
  });

  // ─── findAll ────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns first page with hasMore=false when items fit within limit', async () => {
      const notes = [makeNote({ id: 'n1' }), makeNote({ id: 'n2' })];
      mockPrisma.$transaction.mockResolvedValueOnce([2, notes]);

      const result = await service.findAll(USER_ID, { limit: 20 } as NotesQueryDto);

      expect(result.items).toHaveLength(2);
      expect(result.hasMore).toBe(false);
      expect(result.nextCursor).toBeNull();
      expect(result.total).toBe(2);
    });

    it('returns hasMore=true and nextCursor when more items exist', async () => {
      // Simulate limit=2: service fetches limit+1=3 rows, gets 3 back
      const notes = [
        makeNote({ id: 'n1' }),
        makeNote({ id: 'n2' }),
        makeNote({ id: 'n3' }), // extra sentinel
      ];
      mockPrisma.$transaction.mockResolvedValueOnce([10, notes]);

      const result = await service.findAll(USER_ID, { limit: 2 } as NotesQueryDto);

      expect(result.items).toHaveLength(2);
      expect(result.hasMore).toBe(true);
      expect(result.nextCursor).toBe('n2'); // last of the returned page
      expect(result.total).toBe(10);
    });

    it('passes cursor to prisma findMany as skip-1 cursor', async () => {
      mockPrisma.$transaction.mockImplementationOnce(async (queries: unknown[]) => {
        return Promise.all(queries as Promise<unknown>[]);
      });
      mockPrisma.note.count.mockResolvedValueOnce(5);
      mockPrisma.note.findMany.mockResolvedValueOnce([makeNote()]);

      await service.findAll(USER_ID, { cursor: 'note-cursor', limit: 20 } as NotesQueryDto);

      expect(mockPrisma.note.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ cursor: { id: 'note-cursor' }, skip: 1 }),
      );
    });

    it('uses default limit of 20 when limit is not provided', async () => {
      mockPrisma.$transaction.mockImplementationOnce(async (queries: unknown[]) => {
        return Promise.all(queries as Promise<unknown>[]);
      });
      mockPrisma.note.count.mockResolvedValueOnce(0);
      mockPrisma.note.findMany.mockResolvedValueOnce([]);

      await service.findAll(USER_ID, {} as NotesQueryDto);

      expect(mockPrisma.note.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 21 }), // limit + 1 = 20 + 1
      );
    });
  });

  // ─── create ─────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto: CreateNoteDto = { title: 'My Note', body: 'Content here' };

    it('creates the note and enqueues an ingestion job', async () => {
      const created = makeNote({ id: 'note-new', title: dto.title, body: dto.body });
      mockPrisma.note.create.mockResolvedValueOnce(created);
      mockQueue.add.mockResolvedValueOnce({ id: 'note-note-new' });

      const result = await service.create(USER_ID, dto);

      expect(mockPrisma.note.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: USER_ID, title: dto.title, body: dto.body }),
        }),
      );
      expect(mockQueue.add).toHaveBeenCalledWith(
        'ingest',
        expect.objectContaining({ objectType: 'note', objectId: 'note-new' }),
        expect.objectContaining({ jobId: 'note-note-new' }),
      );
      expect(result.id).toBe('note-new');
    });

    it('returns a NoteDto with correct shape', async () => {
      const created = makeNote({ id: 'note-shape' });
      mockPrisma.note.create.mockResolvedValueOnce(created);
      mockQueue.add.mockResolvedValueOnce({});

      const result = await service.create(USER_ID, dto);

      expect(result).toMatchObject({
        id: 'note-shape',
        userId: USER_ID,
        title: created.title,
        body: created.body,
        attachments: [],
        syncedAt: created.syncedAt.toISOString(),
      });
    });
  });

  // ─── sync ────────────────────────────────────────────────────────────────────

  describe('sync', () => {
    it('creates a new note when no id supplied (offline note)', async () => {
      const newNote = makeNote({ id: 'new-srv-id' });

      mockPrisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          note: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue(newNote),
          },
        };
        await fn(tx);
      });
      mockQueue.add.mockResolvedValue({});

      const dto: SyncNotesDto = {
        notes: [{ clientId: 'local-1', title: 'Offline Note', body: 'Body' }],
      };

      const result = await service.sync(USER_ID, dto);

      expect(result.added).toHaveLength(1);
      expect(result.added[0]).toEqual({ clientId: 'local-1', serverId: 'new-srv-id' });
      expect(result.updated).toHaveLength(0);
      expect(result.unchanged).toHaveLength(0);
      expect(result.total).toBe(1);
    });

    it('updates an existing note when client is newer', async () => {
      const serverNote = makeNote({ id: 'srv-1', syncedAt: new Date('2024-01-01T00:00:00Z') });
      const updatedNote = makeNote({
        id: 'srv-1',
        title: 'Updated',
        syncedAt: new Date('2024-01-02T00:00:00Z'),
      });

      mockPrisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          note: {
            findFirst: jest.fn().mockResolvedValue(serverNote),
            update: jest.fn().mockResolvedValue(updatedNote),
          },
        };
        await fn(tx);
      });
      mockQueue.add.mockResolvedValue({});

      const dto: SyncNotesDto = {
        notes: [
          {
            clientId: 'local-1',
            id: 'srv-1',
            clientUpdatedAt: '2024-01-02T12:00:00Z', // newer than server syncedAt
            title: 'Updated',
            body: 'New body',
          },
        ],
      };

      const result = await service.sync(USER_ID, dto);

      expect(result.updated).toHaveLength(1);
      expect(result.updated[0].id).toBe('srv-1');
      expect(result.added).toHaveLength(0);
      expect(result.unchanged).toHaveLength(0);
    });

    it('marks note as unchanged when server is newer', async () => {
      const serverNote = makeNote({ id: 'srv-2', syncedAt: new Date('2024-06-01T00:00:00Z') });

      mockPrisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          note: {
            findFirst: jest.fn().mockResolvedValue(serverNote),
          },
        };
        await fn(tx);
      });

      const dto: SyncNotesDto = {
        notes: [
          {
            clientId: 'local-2',
            id: 'srv-2',
            clientUpdatedAt: '2024-01-01T00:00:00Z', // older than server
            title: 'Old title',
            body: 'Old body',
          },
        ],
      };

      const result = await service.sync(USER_ID, dto);

      expect(result.unchanged).toEqual(['srv-2']);
      expect(result.added).toHaveLength(0);
      expect(result.updated).toHaveLength(0);
    });

    it('force-pushes when clientUpdatedAt is absent', async () => {
      const serverNote = makeNote({ id: 'srv-3', syncedAt: new Date('2099-12-31T00:00:00Z') });
      const updatedNote = makeNote({ id: 'srv-3', title: 'Force-pushed' });

      mockPrisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          note: {
            findFirst: jest.fn().mockResolvedValue(serverNote),
            update: jest.fn().mockResolvedValue(updatedNote),
          },
        };
        await fn(tx);
      });
      mockQueue.add.mockResolvedValue({});

      const dto: SyncNotesDto = {
        notes: [
          {
            clientId: 'local-3',
            id: 'srv-3',
            // no clientUpdatedAt → force-push
            title: 'Force-pushed',
            body: 'Body',
          },
        ],
      };

      const result = await service.sync(USER_ID, dto);

      expect(result.updated).toHaveLength(1);
      expect(result.unchanged).toHaveLength(0);
    });

    it('enqueues ingestion jobs AFTER transaction commits', async () => {
      const order: string[] = [];

      mockPrisma.$transaction.mockImplementationOnce(async (fn: (tx: unknown) => Promise<void>) => {
        const tx = {
          note: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockImplementation(async () => {
              order.push('db-create');
              return makeNote({ id: 'seq-1' });
            }),
          },
        };
        await fn(tx);
        order.push('tx-commit');
      });

      mockQueue.add.mockImplementation(async () => {
        order.push('enqueue');
        return {};
      });

      const dto: SyncNotesDto = {
        notes: [{ clientId: 'c1', title: 'T', body: 'B' }],
      };

      await service.sync(USER_ID, dto);

      expect(order).toEqual(['db-create', 'tx-commit', 'enqueue']);
    });
  });
});
