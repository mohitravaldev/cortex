import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { createHash } from 'crypto';
import {
  IngestionProcessor,
  IngestionJobData,
  CHUNK_WORDS,
  OVERLAP_WORDS,
} from './ingestion.processor';
import { PrismaService } from '../prisma/prisma.service';
import { EmbeddingService } from '../ai/embedding.service';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** Build a string of N distinct words: "w0 w1 w2 …" */
function words(n: number, prefix = 'w'): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(' ');
}

function makeJob(data: IngestionJobData): Job<IngestionJobData> {
  return {
    id: 'job-test',
    data,
    updateProgress: jest.fn().mockResolvedValue(undefined),
  } as unknown as Job<IngestionJobData>;
}

// ─── Mocks ────────────────────────────────────────────────────────────────────

const FAKE_EMBEDDING = Array.from({ length: 1536 }, (_, i) => i * 0.001);

const mockPrisma = {
  note: { findUnique: jest.fn() },
  posRecord: { findUnique: jest.fn() },
  vector: {
    findFirst: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  $transaction: jest.fn(),
  $executeRawUnsafe: jest.fn(),
};

const mockEmbeddingService = {
  embed: jest.fn(),
  formatVector: jest.fn((v: number[]) => `[${v.join(',')}]`),
};

// ─── Suite ───────────────────────────────────────────────────────────────────

describe('IngestionProcessor', () => {
  let processor: IngestionProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockEmbeddingService.embed.mockResolvedValue(FAKE_EMBEDDING);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IngestionProcessor,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EmbeddingService, useValue: mockEmbeddingService },
        { provide: getQueueToken('ingestion'), useValue: {} },
      ],
    }).compile();

    processor = module.get<IngestionProcessor>(IngestionProcessor);
  });

  // ─── chunkText ─────────────────────────────────────────────────────────────

  describe('chunkText', () => {
    it('returns [] for an empty string', () => {
      expect(processor.chunkText('')).toEqual([]);
    });

    it('returns [] for whitespace-only input', () => {
      expect(processor.chunkText('   \t\n  ')).toEqual([]);
    });

    it('returns a single chunk when word count < chunkWords', () => {
      const text = words(10);
      const result = processor.chunkText(text, 20, 5);
      expect(result).toHaveLength(1);
      expect(result[0]).toBe(text);
    });

    it('returns exactly one chunk when word count === chunkWords', () => {
      const text = words(CHUNK_WORDS);
      expect(processor.chunkText(text)).toHaveLength(1);
    });

    it('returns two or more chunks when word count > chunkWords', () => {
      const text = words(CHUNK_WORDS + 1);
      expect(processor.chunkText(text).length).toBeGreaterThanOrEqual(2);
    });

    it('adjacent chunks share exactly overlapWords words', () => {
      const chunkW = 5;
      const overlapW = 2;
      const text = words(12);
      const result = processor.chunkText(text, chunkW, overlapW);

      expect(result.length).toBeGreaterThan(1);
      for (let i = 0; i < result.length - 1; i++) {
        const tail = result[i].split(' ').slice(-overlapW);
        const head = result[i + 1].split(' ').slice(0, overlapW);
        expect(tail).toEqual(head);
      }
    });

    it('last chunk is smaller than chunkWords when remainder < chunkWords', () => {
      // 7 words, chunkW=5, step=3 → chunks at 0-4 and 3-6
      const result = processor.chunkText(words(7), 5, 2);
      expect(result).toHaveLength(2);
      expect(result[1].split(' ').length).toBeLessThan(5);
    });

    it('collapses multiple consecutive whitespace / newlines', () => {
      const result = processor.chunkText('a  b\n\nc   d', 10, 2);
      expect(result).toHaveLength(1);
      expect(result[0]).toBe('a b c d');
    });

    it('applies CHUNK_WORDS=500 and OVERLAP_WORDS=100 by default', () => {
      const text = words(CHUNK_WORDS + 1);
      const result = processor.chunkText(text);
      expect(result.length).toBeGreaterThanOrEqual(2);
      const c0 = result[0].split(' ');
      const c1 = result[1].split(' ');
      expect(c0.slice(-OVERLAP_WORDS)).toEqual(c1.slice(0, OVERLAP_WORDS));
    });

    it('throws RangeError when overlapWords >= chunkWords', () => {
      expect(() => processor.chunkText('a b c', 3, 3)).toThrow(RangeError);
      expect(() => processor.chunkText('a b c', 3, 5)).toThrow(RangeError);
    });
  });

  // ─── ocrStub ───────────────────────────────────────────────────────────────

  describe('ocrStub', () => {
    it('returns the input text unchanged', async () => {
      const input = 'Receipt Total: $42.50';
      await expect(processor.ocrStub(input)).resolves.toBe(input);
    });

    it('logs "OCR stub called"', async () => {
      const inner = processor['logger'] as unknown as { log: jest.Mock };
      const spy = jest.spyOn(inner, 'log');
      await processor.ocrStub('some text');
      expect(spy).toHaveBeenCalledWith('OCR stub called');
    });
  });

  // ─── fetchText ─────────────────────────────────────────────────────────────

  describe('fetchText', () => {
    it('returns "title\\n\\nbody" for a note', async () => {
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: 'My Note', body: 'Body text' });
      await expect(processor.fetchText('note', 'n1')).resolves.toBe('My Note\n\nBody text');
    });

    it('returns rawText for a POS record', async () => {
      mockPrisma.posRecord.findUnique.mockResolvedValueOnce({ rawText: 'Total: $5' });
      await expect(processor.fetchText('pos_record', 'p1')).resolves.toBe('Total: $5');
    });

    it('throws when note is not found', async () => {
      mockPrisma.note.findUnique.mockResolvedValueOnce(null);
      await expect(processor.fetchText('note', 'missing')).rejects.toThrow(
        'Note not found: missing',
      );
    });

    it('throws when POS record is not found', async () => {
      mockPrisma.posRecord.findUnique.mockResolvedValueOnce(null);
      await expect(processor.fetchText('pos_record', 'missing')).rejects.toThrow(
        'PosRecord not found: missing',
      );
    });
  });

  // ─── process — idempotency ─────────────────────────────────────────────────

  describe('process (idempotency)', () => {
    interface MockTx {
      vector: { findFirst: jest.Mock; updateMany: jest.Mock; deleteMany: jest.Mock };
      $executeRawUnsafe: jest.Mock;
    }

    /** Wire up $transaction to run the callback with a fresh mock tx. */
    function setupTransaction(): MockTx {
      const tx: MockTx = {
        vector: {
          findFirst: jest.fn(),
          updateMany: jest.fn().mockResolvedValue({}),
          deleteMany: jest.fn().mockResolvedValue({}),
        },
        $executeRawUnsafe: jest.fn().mockResolvedValue(1),
      };
      mockPrisma.$transaction.mockImplementationOnce((fn: (tx: MockTx) => Promise<void>) => fn(tx));
      return tx;
    }

    it('skips embed when stored chunkHash matches computed hash', async () => {
      const text = words(10);
      const chunkHash = sha256(text); // 10 words → single chunk
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: text });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce({ chunkHash }); // matching hash

      await processor.process(makeJob({ objectType: 'note', objectId: 'n1' }));

      expect(mockEmbeddingService.embed).not.toHaveBeenCalled();
      expect(tx.$executeRawUnsafe).not.toHaveBeenCalled();
    });

    it('re-embeds when stored chunkHash differs (content changed)', async () => {
      const text = words(10);
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: text });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce({ chunkHash: 'old-stale-hash' });

      await processor.process(makeJob({ objectType: 'note', objectId: 'n2' }));

      expect(mockEmbeddingService.embed).toHaveBeenCalledTimes(1);
      expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
    });

    it('embeds when no existing vector row is found', async () => {
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: words(10) });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce(null); // no row yet

      await processor.process(makeJob({ objectType: 'note', objectId: 'n3' }));

      expect(mockEmbeddingService.embed).toHaveBeenCalledTimes(1);
    });

    it('passes the correct chunkHash as 4th SQL argument', async () => {
      const body = words(5);
      const expectedHash = sha256(body);
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce(null);

      await processor.process(makeJob({ objectType: 'note', objectId: 'n4' }));

      // $executeRawUnsafe(sql, objectType, objectId, chunkIndex, chunkHash, vectorLiteral, chunk)
      const args = tx.$executeRawUnsafe.mock.calls[0] as unknown[];
      expect(args[4]).toBe(expectedHash);
    });

    it('deletes stale chunk indices after re-chunking to fewer chunks', async () => {
      // 10-word text → 1 chunk at index 0; previously 3 chunks existed
      const text = words(10);
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: text });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce(null); // embed the single chunk

      await processor.process(makeJob({ objectType: 'note', objectId: 'n5' }));

      expect(tx.vector.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ chunkIndex: { gte: 1 } }),
        }),
      );
    });

    it('purges all vectors when the processed text is empty', async () => {
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: '' });

      const tx = setupTransaction();

      await processor.process(makeJob({ objectType: 'note', objectId: 'n6' }));

      expect(mockEmbeddingService.embed).not.toHaveBeenCalled();
      expect(tx.vector.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { objectType: 'note', objectId: 'n6' },
        }),
      );
    });

    it('sets posRecordId FK when objectType is pos_record', async () => {
      mockPrisma.posRecord.findUnique.mockResolvedValueOnce({ rawText: words(10) });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce(null);

      await processor.process(makeJob({ objectType: 'pos_record', objectId: 'p1' }));

      expect(tx.vector.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { posRecordId: 'p1' } }),
      );
    });

    it('sets noteId FK when objectType is note', async () => {
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: words(10) });

      const tx = setupTransaction();
      tx.vector.findFirst.mockResolvedValueOnce(null);

      await processor.process(makeJob({ objectType: 'note', objectId: 'n7' }));

      expect(tx.vector.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { noteId: 'n7' } }),
      );
    });

    it('skips only unchanged chunks and embeds changed ones in multi-chunk text', async () => {
      // Produce exactly 2 chunks by using CHUNK_WORDS + 1 words
      const bigText = words(CHUNK_WORDS + 1);
      mockPrisma.note.findUnique.mockResolvedValueOnce({ title: '', body: bigText });

      const chunks = processor.chunkText(bigText);
      expect(chunks.length).toBeGreaterThanOrEqual(2);

      const tx = setupTransaction();
      // chunk 0 → matching hash (skip), chunk 1 → null (embed)
      tx.vector.findFirst
        .mockResolvedValueOnce({ chunkHash: sha256(chunks[0]) }) // skip
        .mockResolvedValueOnce(null); // embed

      await processor.process(makeJob({ objectType: 'note', objectId: 'n8' }));

      expect(mockEmbeddingService.embed).toHaveBeenCalledTimes(1);
      expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
    });
  });
});
