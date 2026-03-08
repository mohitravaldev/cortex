import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';
import { EmbeddingService } from './embedding.service';
import { LLM_PROVIDER_TOKEN } from './providers/llm-provider.interface';
import { VECTOR_ADAPTER_TOKEN } from './providers/vector-adapter.interface';

const mockVectorAdapter = {
  search: jest.fn(),
};

const mockEmbeddingService = {
  embed: jest.fn().mockResolvedValue(new Array(1536).fill(0.1)),
  formatVector: jest.fn().mockReturnValue('[' + new Array(1536).fill('0.1').join(',') + ']'),
};

const mockLlmProvider = {
  embed: jest.fn(),
  complete: jest.fn().mockResolvedValue('The total revenue was $4,510.50.'),
};

const mockConfigService = {
  get: jest.fn().mockReturnValue('openai'),
  getOrThrow: jest.fn().mockReturnValue('sk-test'),
};

describe('AiService (RagService)', () => {
  let service: AiService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: EmbeddingService, useValue: mockEmbeddingService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: LLM_PROVIDER_TOKEN, useValue: mockLlmProvider },
        { provide: VECTOR_ADAPTER_TOKEN, useValue: mockVectorAdapter },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('query', () => {
    it('should embed query, search vectors, call LLM, and return answer + sources', async () => {
      mockEmbeddingService.embed.mockResolvedValue(new Array(1536).fill(0.1));
      mockVectorAdapter.search.mockResolvedValue([
        {
          id: 'v1',
          objectType: 'note',
          objectId: 'note-1',
          chunkIndex: 0,
          text: 'Net sales: $4,510.50',
          score: 0.92,
        },
      ]);
      mockLlmProvider.complete.mockResolvedValue('The revenue was $4,510.50.');

      const result = await service.query(
        { question: 'What was net sales?', page: 1, pageSize: 8 },
        'user-1',
      );

      expect(result.answer).toContain('4,510.50');
      expect(result.sources).toHaveLength(1);
      expect(result.sources[0].objectType).toBe('note');
      expect(result.sources[0].score).toBe(0.92);
      expect(mockEmbeddingService.embed).toHaveBeenCalledWith('What was net sales?');
      expect(mockVectorAdapter.search).toHaveBeenCalledWith(new Array(1536).fill(0.1), 8);
    });

    it('should sanitize HTML in the answer', async () => {
      mockEmbeddingService.embed.mockResolvedValue([0.1]);
      mockVectorAdapter.search.mockResolvedValue([]);
      mockLlmProvider.complete.mockResolvedValue('<script>alert("xss")</script>');

      const result = await service.query({ question: 'test?', page: 1, pageSize: 8 }, 'user-1');

      expect(result.answer).not.toContain('<script>');
      expect(result.answer).toContain('&lt;script&gt;');
    });

    it('should paginate sources correctly', async () => {
      mockEmbeddingService.embed.mockResolvedValue([0.1]);
      const sources = Array.from({ length: 8 }, (_, i) => ({
        id: `v${i}`,
        objectType: 'note',
        objectId: `note-${i}`,
        chunkIndex: i,
        text: `chunk ${i}`,
        score: 0.9 - i * 0.05,
      }));
      mockVectorAdapter.search.mockResolvedValue(sources);
      mockLlmProvider.complete.mockResolvedValue('Answer');

      const result = await service.query({ question: 'test?', page: 1, pageSize: 3 }, 'user-1');

      expect(result.sources).toHaveLength(3);
      expect(result.totalSources).toBe(8);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(3);
    });
  });
});
