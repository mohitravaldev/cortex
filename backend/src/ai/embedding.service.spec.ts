import { Test, TestingModule } from '@nestjs/testing';
import { EmbeddingService } from './embedding.service';
import { LLM_PROVIDER_TOKEN } from './providers/llm-provider.interface';

const mockLlmProvider = {
  embed: jest.fn(),
  complete: jest.fn(),
};

describe('EmbeddingService', () => {
  let service: EmbeddingService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [EmbeddingService, { provide: LLM_PROVIDER_TOKEN, useValue: mockLlmProvider }],
    }).compile();

    service = module.get<EmbeddingService>(EmbeddingService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('embed', () => {
    it('should call llmProvider.embed and return the vector', async () => {
      const mockVector = new Array(1536).fill(0.05);
      mockLlmProvider.embed.mockResolvedValue(mockVector);

      const result = await service.embed('hello world');

      expect(mockLlmProvider.embed).toHaveBeenCalledWith('hello world');
      expect(result).toEqual(mockVector);
      expect(result).toHaveLength(1536);
    });

    it('should throw for empty text', async () => {
      await expect(service.embed('   ')).rejects.toThrow('Cannot embed empty text');
      expect(mockLlmProvider.embed).not.toHaveBeenCalled();
    });
  });

  describe('formatVector', () => {
    it('should format number array as Postgres vector literal', () => {
      const result = service.formatVector([0.1, 0.2, 0.3]);
      expect(result).toBe('[0.1,0.2,0.3]');
    });

    it('should handle large vectors', () => {
      const vec = new Array(1536).fill(0.123456789);
      const result = service.formatVector(vec);
      expect(result.startsWith('[')).toBe(true);
      expect(result.endsWith(']')).toBe(true);
    });
  });
});
