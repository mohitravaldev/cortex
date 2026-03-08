import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { ILlmProvider } from './llm-provider.interface';

@Injectable()
export class OpenAiAdapter implements ILlmProvider {
  private readonly logger = new Logger(OpenAiAdapter.name);
  private readonly client: OpenAI;
  private readonly embeddingModel = 'text-embedding-3-small';
  private readonly chatModel = 'gpt-4o-mini';
  private readonly temperature = 0.2;

  constructor(private readonly configService: ConfigService) {
    this.client = new OpenAI({
      apiKey: this.configService.getOrThrow<string>('OPENAI_API_KEY'),
    });
  }

  async embed(text: string): Promise<number[]> {
    this.logger.debug(`Embedding text (${text.length} chars) via OpenAI`);
    const response = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: text,
    });
    return response.data[0].embedding;
  }

  async complete(prompt: string): Promise<string> {
    this.logger.debug('Requesting completion from OpenAI');
    const response = await this.client.chat.completions.create({
      model: this.chatModel,
      temperature: this.temperature,
      messages: [{ role: 'user', content: prompt }],
    });
    return response.choices[0]?.message?.content ?? '';
  }
}
