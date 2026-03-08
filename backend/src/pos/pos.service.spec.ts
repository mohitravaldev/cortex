import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { BadRequestException } from '@nestjs/common';
import { PosService } from './pos.service';
import { PrismaService } from '../prisma/prisma.service';
import { ImportPosDto } from './dto/import-pos.dto';
import { PosQueryDto } from './dto/pos-query.dto';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const USER_ID = 'user-xyz';

function makeRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pos-1',
    userId: USER_ID,
    rawText: 'Receipt Total: $10.00',
    parsedJson: { total: 10.0 },
    createdAt: new Date('2024-03-01T10:00:00Z'),
    ...overrides,
  };
}

function makeFile(overrides: Partial<Express.Multer.File> = {}): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'receipt.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    buffer: Buffer.from('fake-image-bytes'),
    size: 1024,
    stream: null as unknown as import('stream').Readable,
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockPrisma = {
  posRecord: {
    count: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  $transaction: jest.fn(),
};

const mockQueue = {
  add: jest.fn(),
};

// ─── Test suite ───────────────────────────────────────────────────────────────

describe('PosService', () => {
  let service: PosService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PosService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: getQueueToken('ingestion'), useValue: mockQueue },
      ],
    }).compile();

    service = module.get<PosService>(PosService);
  });

  // ─── findAll ────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('returns first page with hasMore=false when items fit within limit', async () => {
      const records = [makeRecord({ id: 'p1' }), makeRecord({ id: 'p2' })];
      mockPrisma.$transaction.mockResolvedValueOnce([2, records]);

      const result = await service.findAll(USER_ID, { limit: 20 } as PosQueryDto);

      expect(result.items).toHaveLength(2);
      expect(result.hasMore).toBe(false);
      expect(result.nextCursor).toBeNull();
      expect(result.total).toBe(2);
    });

    it('returns hasMore=true and nextCursor when more items exist', async () => {
      const records = [
        makeRecord({ id: 'p1' }),
        makeRecord({ id: 'p2' }),
        makeRecord({ id: 'p3' }), // sentinel
      ];
      mockPrisma.$transaction.mockResolvedValueOnce([10, records]);

      const result = await service.findAll(USER_ID, { limit: 2 } as PosQueryDto);

      expect(result.items).toHaveLength(2);
      expect(result.hasMore).toBe(true);
      expect(result.nextCursor).toBe('p2');
      expect(result.total).toBe(10);
    });

    it('passes cursor to prisma with skip: 1', async () => {
      mockPrisma.$transaction.mockImplementationOnce(async (queries: unknown[]) => {
        return Promise.all(queries as Promise<unknown>[]);
      });
      mockPrisma.posRecord.count.mockResolvedValueOnce(3);
      mockPrisma.posRecord.findMany.mockResolvedValueOnce([makeRecord()]);

      await service.findAll(USER_ID, { cursor: 'pos-cursor', limit: 20 } as PosQueryDto);

      expect(mockPrisma.posRecord.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ cursor: { id: 'pos-cursor' }, skip: 1 }),
      );
    });
  });

  // ─── import ─────────────────────────────────────────────────────────────────

  describe('import', () => {
    it('throws BadRequestException when neither rawText nor file is provided', async () => {
      await expect(service.import(USER_ID, {} as ImportPosDto, undefined)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('imports successfully with rawText only', async () => {
      const record = makeRecord({ rawText: 'Receipt Total: $11.07' });
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({ id: 'pos-pos-1' });

      const dto: ImportPosDto = { rawText: 'Receipt Total: $11.07' };
      const result = await service.import(USER_ID, dto, undefined);

      expect(mockPrisma.posRecord.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ userId: USER_ID, rawText: 'Receipt Total: $11.07' }),
        }),
      );
      expect(result.record.id).toBe('pos-1');
      expect(result.jobId).toBe('pos-pos-1');
    });

    it('imports successfully with file only', async () => {
      const file = makeFile();
      const record = makeRecord({
        rawText: '[File: receipt.jpg (image/jpeg, 1024 bytes)]',
        parsedJson: {
          _file: { originalname: 'receipt.jpg', mimetype: 'image/jpeg', size: 1024 },
        },
      });
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({ id: 'pos-pos-1' });

      const result = await service.import(USER_ID, {} as ImportPosDto, file);

      const createCall = mockPrisma.posRecord.create.mock.calls[0][0] as {
        data: { rawText: string };
      };
      expect(createCall.data.rawText).toContain('receipt.jpg');
      expect(result.record.id).toBe('pos-1');
    });

    it('concatenates rawText and file reference when both are provided', async () => {
      const file = makeFile();
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const dto: ImportPosDto = { rawText: 'Some extra context' };
      await service.import(USER_ID, dto, file);

      const createCall = mockPrisma.posRecord.create.mock.calls[0][0] as {
        data: { rawText: string };
      };
      expect(createCall.data.rawText).toContain('Some extra context');
      expect(createCall.data.rawText).toContain('receipt.jpg');
    });

    it('merges client-supplied metadata into parsedJson', async () => {
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const dto: ImportPosDto = {
        rawText: 'Total: $55.00',
        metadata: { vendor: 'Acme', currency: 'USD' },
      };
      await service.import(USER_ID, dto, undefined);

      const createCall = mockPrisma.posRecord.create.mock.calls[0][0] as {
        data: { parsedJson: Record<string, unknown> };
      };
      expect(createCall.data.parsedJson).toMatchObject({ vendor: 'Acme', currency: 'USD' });
    });

    it('stores file provenance in parsedJson._file when a file is supplied', async () => {
      const file = makeFile({
        originalname: 'invoice.pdf',
        mimetype: 'application/pdf',
        size: 2048,
      });
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const dto: ImportPosDto = { rawText: 'Invoice Total: $200' };
      await service.import(USER_ID, dto, file);

      const createCall = mockPrisma.posRecord.create.mock.calls[0][0] as {
        data: { parsedJson: Record<string, unknown> };
      };
      expect(createCall.data.parsedJson).toMatchObject({
        _file: { originalname: 'invoice.pdf', mimetype: 'application/pdf', size: 2048 },
      });
    });

    it('enqueues a BullMQ ingestion job with jobId=pos-<recordId>', async () => {
      const record = makeRecord({ id: 'pos-abc' });
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({ id: 'pos-pos-abc' });

      await service.import(USER_ID, { rawText: 'Total: $5.00' } as ImportPosDto, undefined);

      expect(mockQueue.add).toHaveBeenCalledWith(
        'ingest',
        expect.objectContaining({ objectType: 'pos_record', objectId: 'pos-abc' }),
        expect.objectContaining({ jobId: 'pos-pos-abc' }),
      );
    });

    it('returns parseHint indicating metadata merge when metadata supplied', async () => {
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const dto: ImportPosDto = { rawText: 'Total: $1.00', metadata: { ref: 'INV-001' } };
      const result = await service.import(USER_ID, dto, undefined);

      expect(result.parseHint).toMatch(/merged with client-supplied metadata/i);
    });

    it('returns heuristic parseHint when no metadata supplied', async () => {
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const result = await service.import(
        USER_ID,
        { rawText: 'Total: $1.00' } as ImportPosDto,
        undefined,
      );

      expect(result.parseHint).toMatch(/heuristic text extraction/i);
    });

    it('extracts total from rawText via heuristic parser', async () => {
      const record = makeRecord();
      mockPrisma.posRecord.create.mockResolvedValueOnce(record);
      mockQueue.add.mockResolvedValueOnce({});

      const dto: ImportPosDto = { rawText: 'Total: $42.50 Date: 2024-03-01 Receipt #99' };
      await service.import(USER_ID, dto, undefined);

      const createCall = mockPrisma.posRecord.create.mock.calls[0][0] as {
        data: { parsedJson: Record<string, unknown> };
      };
      expect(createCall.data.parsedJson).toMatchObject({ total: 42.5, date: '2024-03-01' });
    });
  });
});
