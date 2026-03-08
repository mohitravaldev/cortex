import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import { EmbeddingService } from './embedding.service';
import { ILlmProvider, LLM_PROVIDER_TOKEN } from './providers/llm-provider.interface';
import { IVectorAdapter, VECTOR_ADAPTER_TOKEN } from './providers/vector-adapter.interface';
import { QueryDto, QueryResponseDto, SourceDto } from './dto/query.dto';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly TOP_K = 8;
  private readonly promptTemplate: string;

  constructor(
    private readonly embeddingService: EmbeddingService,
    private readonly configService: ConfigService,
    @Inject(LLM_PROVIDER_TOKEN) private readonly llmProvider: ILlmProvider,
    @Inject(VECTOR_ADAPTER_TOKEN) private readonly vectorAdapter: IVectorAdapter,
  ) {
    // Load prompt template once at startup
    const templatePath = path.join(__dirname, '..', '..', 'docs', 'prompt-template.txt');
    try {
      this.promptTemplate = fs.readFileSync(templatePath, 'utf-8');
    } catch {
      this.logger.warn(`Prompt template not found at ${templatePath}, using default`);
      this.promptTemplate =
        'Only answer using the provided context.\n' +
        "If the answer is not in the context, respond: I don't know.\n\n" +
        'CONTEXT:\n{context}\n\nQUESTION:\n{question}';
    }
  }

  async query(dto: QueryDto, userId: string): Promise<QueryResponseDto> {
    const { question, page = 1, pageSize = 8 } = dto;

    // Step 1: Embed the query
    this.logger.debug(`Embedding query for user ${userId}`);
    const queryEmbedding = await this.embeddingService.embed(question);

    // Step 2: Vector similarity search (adapter-agnostic)
    const rows = await this.vectorAdapter.search(queryEmbedding, this.TOP_K);

    // Step 3: Assemble context
    const contextText = rows.map((r) => r.text).join('\n\n---\n\n');

    // Step 4: Build prompt from template
    const prompt = this.promptTemplate
      .replace('{context}', contextText || '(no context available)')
      .replace('{question}', question);

    // Step 5: Call LLM
    this.logger.debug('Calling LLM for completion');
    const rawAnswer = await this.llmProvider.complete(prompt);

    // Step 6: HTML-safe sanitization
    const answer = this.sanitizeHtml(rawAnswer);

    // Step 7: Paginate sources
    const allSources: SourceDto[] = rows.map((r) => ({
      objectType: r.objectType,
      objectId: r.objectId,
      chunkIndex: r.chunkIndex,
      score: typeof r.score === 'string' ? parseFloat(r.score) : r.score,
    }));

    const totalSources = allSources.length;
    const start = (page - 1) * pageSize;
    const sources = allSources.slice(start, start + pageSize);

    return { answer, sources, page, pageSize, totalSources };
  }

  private sanitizeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
